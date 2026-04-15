import Redis from 'ioredis';

let redis = null;

export function getRedis() {
    if (!redis) {
        redis = new Redis(process.env.REDIS_URL, {
            maxRetriesPerRequest: 3,
            retryStrategy: (times) => {
                if (times > 3) return null;
                return Math.min(times * 100, 3000);
            }
        });
    }
    return redis;
}