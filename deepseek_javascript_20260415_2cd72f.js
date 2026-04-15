const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { Pool } = require('pg');
const Redis = require('ioredis');
const crypto = require('crypto');

const app = express();

// Middleware
app.use(helmet());
app.use(cors({
    origin: true,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key']
}));
app.use(cookieParser());
app.use(express.json());

// Rate limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100
});
app.use('/api/', limiter);

// Database connections
const pgPool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.NODE_ENV === 'production'
});

const redis = new Redis(process.env.REDIS_URL);

// Middleware для проверки сайта
const authenticateSite = async (req, res, next) => {
    const apiKey = req.headers['x-api-key'];
    const siteDomain = req.headers['x-site-domain'] || req.query.site_domain;
    
    if (!apiKey && !siteDomain) {
        return res.status(401).json({ error: 'Missing authentication' });
    }
    
    let site;
    if (apiKey) {
        const result = await pgPool.query(
            'SELECT * FROM sites WHERE api_key = $1 AND is_active = true',
            [apiKey]
        );
        site = result.rows[0];
    } else if (siteDomain) {
        const result = await pgPool.query(
            'SELECT * FROM sites WHERE site_domain = $1 AND is_active = true',
            [siteDomain]
        );
        site = result.rows[0];
    }
    
    if (!site) {
        return res.status(401).json({ error: 'Invalid or inactive site' });
    }
    
    req.site = site;
    next();
};

// Routes
app.post('/api/identify', authenticateSite, async (req, res) => {
    let clientId = req.cookies[`client_id_${req.site.id}`];
    
    if (!clientId) {
        clientId = crypto.randomUUID();
        res.cookie(`client_id_${req.site.id}`, clientId, {
            maxAge: 365 * 24 * 60 * 60 * 1000,
            httpOnly: false,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production'
        });
    }
    
    // Получаем или создаем сессию
    let sessionId = req.cookies[`session_${req.site.id}`];
    if (!sessionId) {
        sessionId = crypto.randomUUID();
        res.cookie(`session_${req.site.id}`, sessionId, {
            maxAge: 30 * 60 * 1000, // 30 минут
            httpOnly: true,
            sameSite: 'lax'
        });
    }
    
    res.json({ 
        clientId, 
        sessionId,
        widgetConfig: req.site.widget_config
    });
});

app.post('/api/track', authenticateSite, async (req, res) => {
    const { clientId, sessionId, eventType, productId, metadata } = req.body;
    
    // Сохраняем событие
    await pgPool.query(
        `INSERT INTO events (site_id, client_id, session_id, event_type, product_id, metadata) 
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [req.site.id, clientId, sessionId, eventType, productId, metadata]
    );
    
    // Обновляем профиль в Redis
    const profileKey = `profile:${req.site.id}:${clientId}`;
    let profile = await redis.get(profileKey);
    profile = profile ? JSON.parse(profile) : { 
        categories: new Set(),
        viewedProducts: new Set(),
        lastSeen: Date.now()
    };
    
    // Обновляем предпочтения на основе событий
    if (eventType === 'view_category' && metadata?.category) {
        profile.categories.add(metadata.category);
    }
    if (eventType === 'view_product' && productId) {
        profile.viewedProducts.add(productId);
    }
    
    // Конвертируем Set в массивы для JSON
    const profileToStore = {
        categories: Array.from(profile.categories),
        viewedProducts: Array.from(profile.viewedProducts),
        lastSeen: profile.lastSeen
    };
    
    await redis.set(profileKey, JSON.stringify(profileToStore), 'EX', 86400);
    
    res.json({ status: 'ok' });
});

app.get('/api/recommendations/:clientId', authenticateSite, async (req, res) => {
    const { clientId } = req.params;
    const profileKey = `profile:${req.site.id}:${clientId}`;
    const profileRaw = await redis.get(profileKey);
    
    if (!profileRaw) {
        return res.json({ products: [], config: req.site.widget_config });
    }
    
    const profile = JSON.parse(profileRaw);
    
    // Получаем активные правила для сайта
    const rules = await pgPool.query(
        `SELECT * FROM site_rules 
         WHERE site_id = $1 AND is_active = true 
         ORDER BY priority DESC`,
        [req.site.id]
    );
    
    // Оцениваем каждое правило
    const recommendedProductIds = new Set();
    const ruleScores = [];
    
    for (const rule of rules.rows) {
        let score = 0;
        let shouldApply = false;
        
        switch (rule.condition_type) {
            case 'category_viewed':
                if (profile.categories.includes(rule.condition_params.category)) {
                    shouldApply = true;
                    score = profile.categories.filter(c => c === rule.condition_params.category).length;
                }
                break;
            case 'product_viewed':
                // Рекомендуем похожие товары на основе просмотренных
                if (profile.viewedProducts.length > 0) {
                    shouldApply = true;
                    score = profile.viewedProducts.length;
                }
                break;
            case 'frequently_bought_together':
                // Простая логика: если купил продукт A, рекомендую B
                if (profile.purchasedProducts?.includes(rule.condition_params.product_a)) {
                    shouldApply = true;
                    score = 2;
                }
                break;
        }
        
        if (shouldApply) {
            rule.condition_params.recommended_product_ids.forEach(id => recommendedProductIds.add(id));
            ruleScores.push({ ruleId: rule.id, score });
        }
    }
    
    // Получаем продукты
    let products = [];
    if (recommendedProductIds.size > 0) {
        const productIds = Array.from(recommendedProductIds);
        const result = await pgPool.query(
            `SELECT * FROM site_products 
             WHERE site_id = $1 AND id = ANY($2::int[])
             LIMIT ${req.site.widget_config.display?.maxProducts || 5}`,
            [req.site.id, productIds]
        );
        products = result.rows;
    }
    
    res.json({ 
        products,
        config: req.site.widget_config,
        trackingId: clientId
    });
});

// Admin routes (защищены отдельным ключом)
const authenticateAdmin = (req, res, next) => {
    const adminKey = req.headers['x-admin-key'];
    if (adminKey !== process.env.ADMIN_API_KEY) {
        return res.status(403).json({ error: 'Unauthorized' });
    }
    next();
};

app.get('/api/admin/sites', authenticateAdmin, async (req, res) => {
    const result = await pgPool.query('SELECT id, site_domain, site_name, api_key, widget_config, is_active, created_at FROM sites');
    res.json(result.rows);
});

app.post('/api/admin/sites', authenticateAdmin, async (req, res) => {
    const { site_domain, site_name, widget_config } = req.body;
    const api_key = crypto.randomBytes(32).toString('hex');
    
    const result = await pgPool.query(
        `INSERT INTO sites (site_domain, site_name, api_key, widget_config) 
         VALUES ($1, $2, $3, $4) 
         RETURNING *`,
        [site_domain, site_name, api_key, widget_config || {}]
    );
    
    res.json(result.rows[0]);
});

app.put('/api/admin/sites/:siteId/config', authenticateAdmin, async (req, res) => {
    const { siteId } = req.params;
    const { widget_config } = req.body;
    
    await pgPool.query(
        'UPDATE sites SET widget_config = $1 WHERE id = $2',
        [widget_config, siteId]
    );
    
    res.json({ status: 'ok' });
});

app.get('/api/admin/sites/:siteId/products', authenticateAdmin, async (req, res) => {
    const { siteId } = req.params;
    const result = await pgPool.query(
        'SELECT * FROM site_products WHERE site_id = $1 ORDER BY id',
        [siteId]
    );
    res.json(result.rows);
});

app.post('/api/admin/sites/:siteId/products', authenticateAdmin, async (req, res) => {
    const { siteId } = req.params;
    const { external_id, name, category, price, image_url, product_url, metadata } = req.body;
    
    const result = await pgPool.query(
        `INSERT INTO site_products (site_id, external_id, name, category, price, image_url, product_url, metadata) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (site_id, external_id) 
         DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category, price = EXCLUDED.price,
                       image_url = EXCLUDED.image_url, product_url = EXCLUDED.product_url
         RETURNING *`,
        [siteId, external_id, name, category, price, image_url, product_url, metadata]
    );
    
    res.json(result.rows[0]);
});

app.post('/api/admin/sites/:siteId/rules', authenticateAdmin, async (req, res) => {
    const { siteId } = req.params;
    const { rule_name, condition_type, condition_params, recommended_product_ids, priority } = req.body;
    
    const result = await pgPool.query(
        `INSERT INTO site_rules (site_id, rule_name, condition_type, condition_params, recommended_product_ids, priority) 
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [siteId, rule_name, condition_type, condition_params, recommended_product_ids, priority || 0]
    );
    
    res.json(result.rows[0]);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});