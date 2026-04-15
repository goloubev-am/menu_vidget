import { query, initTables } from '../lib/db.js';
import { getRedis } from '../lib/redis.js';
import { authenticateSite } from '../lib/auth.js';
import { v4 as uuidv4 } from 'uuid';

export default async function handler(req, res) {
    // CORS headers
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
        
        const siteDomain = req.headers['x-site-domain'] || req.query.site_domain;
        if (!siteDomain) {
            return res.status(400).json({ error: 'Site domain required' });
        }
        
        const result = await query(
            'SELECT * FROM sites WHERE site_domain = $1 AND is_active = true',
            [siteDomain]
        );
        
        if (result.rows.length === 0) {
            return res.status(401).json({ error: 'Site not found or inactive' });
        }
        
        const site = result.rows[0];
        const auth = authenticateSite(req, site);
        if (auth.error) {
            return res.status(auth.status).json({ error: auth.error });
        }
        
        // Get or create client ID from cookie
        let clientId = req.cookies[`client_id_${site.id}`];
        let sessionId = req.cookies[`session_${site.id}`];
        
        if (!clientId) {
            clientId = uuidv4();
        }
        
        if (!sessionId) {
            sessionId = uuidv4();
        }
        
        // Set cookies
        res.setHeader('Set-Cookie', [
            `client_id_${site.id}=${clientId}; Max-Age=${365*24*60*60}; Path=/; HttpOnly=false; SameSite=Lax${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`,
            `session_${site.id}=${sessionId}; Max-Age=${30*60}; Path=/; HttpOnly=true; SameSite=Lax${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`
        ]);
        
        res.status(200).json({
            clientId,
            sessionId,
            widgetConfig: site.widget_config
        });
    } catch (error) {
        console.error('Identify error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
}