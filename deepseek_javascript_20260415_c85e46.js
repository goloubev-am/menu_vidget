import { query, initTables } from '../../lib/db.js';
import { getRedis } from '../../lib/redis.js';

export default async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Credentials', true);
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-API-Key, X-Site-Domain');
    
    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }
    
    if (req.method !== 'GET') {
        return res.status(405).json({ error: 'Method not allowed' });
    }
    
    try {
        await initTables();
        
        const { clientId } = req.query;
        const siteDomain = req.headers['x-site-domain'] || req.query.site_domain;
        
        if (!clientId || !siteDomain) {
            return res.status(400).json({ error: 'Missing clientId or siteDomain' });
        }
        
        // Get site
        const siteResult = await query(
            'SELECT * FROM sites WHERE site_domain = $1 AND is_active = true',
            [siteDomain]
        );
        
        if (siteResult.rows.length === 0) {
            return res.status(401).json({ error: 'Site not found' });
        }
        
        const site = siteResult.rows[0];
        
        // Get profile from Redis
        const redis = getRedis();
        const profileKey = `profile:${site.id}:${clientId}`;
        const profileRaw = await redis.get(profileKey);
        
        if (!profileRaw) {
            return res.status(200).json({ 
                products: [],
                config: site.widget_config
            });
        }
        
        const profile = JSON.parse(profileRaw);
        
        // Get active rules
        const rulesResult = await query(
            `SELECT * FROM site_rules 
             WHERE site_id = $1 AND is_active = true 
             ORDER BY priority DESC`,
            [site.id]
        );
        
        // Evaluate rules
        const recommendedProductIds = new Set();
        
        for (const rule of rulesResult.rows) {
            let shouldApply = false;
            
            switch (rule.condition_type) {
                case 'category_viewed':
                    if (profile.categories.includes(rule.condition_params?.category)) {
                        shouldApply = true;
                    }
                    break;
                case 'product_viewed':
                    if (profile.viewedProducts.length > 0) {
                        shouldApply = true;
                    }
                    break;
                case 'frequently_bought_together':
                    if (profile.purchasedProducts?.includes(rule.condition_params?.product_a)) {
                        shouldApply = true;
                    }
                    break;
            }
            
            if (shouldApply && rule.recommended_product_ids) {
                rule.recommended_product_ids.forEach(id => recommendedProductIds.add(id));
            }
        }
        
        // Get products
        let products = [];
        if (recommendedProductIds.size > 0) {
            const productIds = Array.from(recommendedProductIds);
            const productsResult = await query(
                `SELECT * FROM site_products 
                 WHERE site_id = $1 AND id = ANY($2::int[])
                 LIMIT ${site.widget_config.display?.maxProducts || 5}`,
                [site.id, productIds]
            );
            products = productsResult.rows;
        }
        
        res.status(200).json({
            products,
            config: site.widget_config,
            trackingId: clientId
        });
    } catch (error) {
        console.error('Recommendations error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
}