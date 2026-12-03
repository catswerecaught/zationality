import { ServiceError } from './providers.js';
export const prefix = 'zationality:v2:';
export function redisConfigured() { return !!((process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL) && (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN)); }
export async function redis<T = any>(...command: (string | number)[]): Promise<T> {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new ServiceError('服务存储尚未配置，请联系站点管理员。', 'STORAGE_UNAVAILABLE', 503);
  try {
    const response = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(command), signal: AbortSignal.timeout(10000) });
    const data = await response.json();
    if (!response.ok || data.error) throw new Error('Redis request failed');
    return data.result as T;
  } catch { throw new ServiceError('服务存储暂不可用，请稍后重试。', 'STORAGE_UNAVAILABLE', 503); }
}
export const reportTTL = () => Math.max(3600, Math.min(30 * 86400, Number(process.env.REPORT_TTL_SECONDS) || 7 * 86400));
