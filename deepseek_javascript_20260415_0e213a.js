import { query, initTables } from '../lib/db.js';
import { getRedis } from '../lib/redis.js';

export default async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Credentials', true);
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-API-Key, X-Site-Domain');
    
    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }
    
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }
    
    try {
        await initTables();
        
        const { clientId, sessionId, eventType, productId, metadata, siteDomain } = req.body;
        
        if (!clientId || !eventType) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        
        // Get site
        const siteResult = await query(
            'SELECT id FROM sites WHERE site_domain = $1 AND is_active = true',
            [siteDomain || req.headers['x-site-domain']]
        );
        
        if (siteResult.rows.length === 0) {
            return res.status(401).json({ error: 'Site not found' });
        }
        
        const siteId = siteResult.rows[0].id;
        
        // Save event
        await query(
            `INSERT INTO events (site_id, client_id, session_id, event_type, product_id, metadata) 
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [siteId, clientId, sessionId, eventType, productId, metadata || {}]
        );
        
        // Update profile in Redis
        const redis = getRedis();
        const profileKey = `profile:${siteId}:${clientId}`;
        let profile = await redis.get(profileKey);
        profile = profile ? JSON.parse(profile) : { 
            categories: [],
            viewedProducts: [],
            lastSeen: Date.now()
        };
        
        if (eventType === 'view_category' && metadata?.category) {
            if (!profile.categories.includes(metadata.category)) {
                profile.categories.push(metadata.category);
            }
        }
        if (eventType === 'view_product' && productId) {
            if (!profile.viewedProducts.includes(productId)) {
                profile.viewedProducts.push(productId);
            }
        }
        
        profile.lastSeen = Date.now();
        await redis.set(profileKey, JSON.stringify(profile), 'EX', 86400);
        
        res.status(200).json({ status: 'ok' });
    } catch (error) {
        console.error('Track error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
}