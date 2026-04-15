import { sql } from '@vercel/postgres';
import pg from 'pg';

const { Pool } = pg;

let pool = null;

export async function getDb() {
    if (!pool) {
        pool = new Pool({
            connectionString: process.env.DATABASE_URL,
            ssl: {
                rejectUnauthorized: false
            },
            max: 1, // Vercel serverless ограничения
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 10000,
        });
    }
    return pool;
}

export async function query(text, params) {
    const db = await getDb();
    try {
        return await db.query(text, params);
    } catch (error) {
        console.error('Database query error:', error);
        throw error;
    }
}

// Инициализация таблиц (только при первом запуске)
export async function initTables() {
    const createTablesSQL = `
        CREATE TABLE IF NOT EXISTS sites (
            id SERIAL PRIMARY KEY,
            site_domain VARCHAR(255) UNIQUE NOT NULL,
            site_name VARCHAR(255),
            api_key VARCHAR(64) UNIQUE NOT NULL,
            widget_config JSONB DEFAULT '{
                "theme": {
                    "primaryColor": "#3B82F6",
                    "position": "bottom-right",
                    "title": "Рекомендуем для вас"
                },
                "display": {
                    "maxProducts": 5,
                    "showImages": true,
                    "showPrices": true
                }
            }',
            is_active BOOLEAN DEFAULT true,
            created_at TIMESTAMP DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS site_products (
            id SERIAL PRIMARY KEY,
            site_id INTEGER REFERENCES sites(id) ON DELETE CASCADE,
            external_id VARCHAR(255) NOT NULL,
            name TEXT NOT NULL,
            category VARCHAR(255),
            price DECIMAL(10,2),
            image_url TEXT,
            product_url TEXT,
            metadata JSONB,
            UNIQUE(site_id, external_id)
        );

        CREATE TABLE IF NOT EXISTS site_rules (
            id SERIAL PRIMARY KEY,
            site_id INTEGER REFERENCES sites(id) ON DELETE CASCADE,
            rule_name VARCHAR(255),
            condition_type VARCHAR(100),
            condition_params JSONB,
            recommended_product_ids INTEGER[],
            priority INTEGER DEFAULT 0,
            is_active BOOLEAN DEFAULT true
        );

        CREATE TABLE IF NOT EXISTS events (
            id SERIAL PRIMARY KEY,
            site_id INTEGER REFERENCES sites(id) ON DELETE CASCADE,
            client_id VARCHAR(255),
            session_id VARCHAR(255),
            event_type VARCHAR(50),
            product_id INTEGER REFERENCES site_products(id),
            metadata JSONB,
            created_at TIMESTAMP DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_events_site_client ON events(site_id, client_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_events_site_type ON events(site_id, event_type, created_at);
    `;
    
    await query(createTablesSQL);
}