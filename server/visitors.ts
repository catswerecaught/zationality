import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import { isIP } from 'node:net';
import { redis, prefix } from './redis.js';
import { ServiceError } from './providers.js';
const cookieName = 'zationality_device';
function secret() {
  const value = process.env.VISITOR_SIGNING_SECRET;
  if (!value || value.length < 32) throw new ServiceError('访客服务尚未配置，请联系站点管理员。', 'VISITOR_UNAVAILABLE', 503);
  return value;
}
export function hashIdentity(value: string) { return createHmac('sha256', secret()).update(value).digest('hex'); }
export function visitor(req: Request, res: Response) {
  const raw = req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1) || '';
  const [candidate, signature] = raw.split('.');
  const expected = hashIdentity(candidate || '');
  const verified = /^[a-f0-9-]{36}$/.test(candidate || '') && /^[a-f0-9]{64}$/.test(signature || '') && timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  const id = verified ? candidate : randomUUID();
  if (!verified) res.append('Set-Cookie', `${cookieName}=${id}.${hashIdentity(id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${process.env.VERCEL || process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
  // Vercel overwrites this header at its trusted edge; never trust user X-Forwarded-For.
  const edgeIP = req.headers['x-vercel-forwarded-for'];
  const ip = process.env.VERCEL ? (typeof edgeIP === 'string' ? edgeIP.split(',')[0].trim() : '') : (req.socket.remoteAddress || '');
  if (!isIP(ip)) throw new ServiceError('无法确认访问来源，请稍后重试。', 'INVALID_CLIENT_IP', 503);
  return { device: hashIdentity(`device:${id}`), ip: hashIdentity(`ip:${ip}`) };
}
export function dayWindow(now = Date.now()) {
  const shifted = new Date(now + 8 * 3600000);
  return { day: shifted.toISOString().slice(0, 10), reset: Math.floor((Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() + 1) - 8 * 3600000) / 1000) };
}
// All checks and increments are atomic across Vercel instances. Redis TIME avoids client clock trust.
export const admissionScript = `
local now = tonumber(redis.call('TIME')[1])
for i=1,2 do
 if tonumber(redis.call('GET', KEYS[i]) or '0') >= 10 then return {0, 'daily', tonumber(ARGV[1])-now} end
end
local wait = 0
for i=3,4 do wait = math.max(wait, redis.call('TTL', KEYS[i])) end
if wait > 0 then return {0, 'cooldown', wait} end
for i=1,2 do redis.call('INCR', KEYS[i]); redis.call('EXPIREAT', KEYS[i], ARGV[1]) end
for i=3,4 do redis.call('SET', KEYS[i], '1', 'EX', 10) end
return {1, tostring(redis.call('GET', KEYS[1])), tostring(redis.call('GET', KEYS[2]))}
`;
function keys(identity: { device: string; ip: string }) {
  const { day, reset } = dayWindow();
  return { reset, values: [`${prefix}daily:${day}:device:${identity.device}`, `${prefix}daily:${day}:ip:${identity.ip}`, `${prefix}cooldown:device:${identity.device}`, `${prefix}cooldown:ip:${identity.ip}`] };
}
export async function admit(identity: { device: string; ip: string }) {
  const { reset, values } = keys(identity);
  const result = await redis<(string | number)[]>('EVAL', admissionScript, 4, ...values, reset);
  if (Number(result[0]) !== 1) {
    const wait = Math.max(1, Number(result[2]));
    throw new RateError(result[1] === 'daily' ? '此设备或 IP 今日已使用 10 次，请明天再来。' : `两次搜索至少间隔 10 秒，请 ${wait} 秒后再试。`, wait);
  }
}
export class RateError extends ServiceError { constructor(message: string, public retryAfter: number) { super(message, 'RATE_LIMITED', 429); } }
export async function usage(identity: { device: string; ip: string }) {
  const { reset, values } = keys(identity);
  const counts = await redis<(string | null)[]>('MGET', ...values.slice(0, 2));
  return { limit: 10, remaining: Math.max(0, 10 - Math.max(...counts.map(Number))), resets_at: new Date(reset * 1000).toISOString(), interval_seconds: 10 };
}
