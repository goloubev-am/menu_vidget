export function authenticateSite(req, siteFromDb) {
    const apiKey = req.headers['x-api-key'];
    const siteDomain = req.headers['x-site-domain'] || req.query.site_domain;
    
    if (!apiKey && !siteDomain) {
        return { error: 'Missing authentication', status: 401 };
    }
    
    if (apiKey && siteFromDb.api_key === apiKey) {
        return { site: siteFromDb };
    }
    
    if (siteDomain && siteFromDb.site_domain === siteDomain && siteFromDb.is_active) {
        return { site: siteFromDb };
    }
    
    return { error: 'Invalid authentication', status: 401 };
}

export function authenticateAdmin(req) {
    const adminKey = req.headers['x-admin-key'];
    if (adminKey !== process.env.ADMIN_API_KEY) {
        return { error: 'Unauthorized', status: 403 };
    }
    return { success: true };
}