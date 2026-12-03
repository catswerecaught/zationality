import type { HistoryItem, Report } from '../shared/types.js';
import { redis, prefix, reportTTL } from './redis.js';
const valid = (id: string) => /^[a-f0-9]{24}$/.test(id);
export async function readReport(id: string): Promise<Report | null> {
  if (!valid(id)) return null;
  const source = await redis<string | null>('GET', `${prefix}report:${id}`);
  return source ? JSON.parse(source) : null;
}
export async function saveReport(report: Report) {
  await redis('SET', `${prefix}report:${report.id}`, JSON.stringify(report), 'EX', reportTTL());
}
// Per-device history stores references. Removing it never deletes another visitor's cached report.
export async function rememberReport(device: string, id: string) {
  await redis('EVAL', "redis.call('ZADD', KEYS[1], ARGV[1], ARGV[2]); redis.call('ZREMRANGEBYRANK', KEYS[1], 0, -51); redis.call('EXPIRE', KEYS[1], ARGV[3]); return 1", 1, `${prefix}history:${device}`, Date.now(), id, reportTTL());
}
export async function listReports(device: string): Promise<HistoryItem[]> {
  const ids = await redis<string[]>('ZREVRANGE', `${prefix}history:${device}`, 0, 19);
  const reports = await Promise.all(ids.map(readReport));
  return reports.filter((r): r is Report => !!r).map(({ id, query, created_at, requested_count, audited_count }) => ({ id, query, created_at, requested_count, audited_count }));
}
export async function readOwnReport(device: string, id: string) {
  if (!valid(id) || await redis('ZSCORE', `${prefix}history:${device}`, id) === null) return null;
  return readReport(id);
}
export async function clearReports(device: string) { return redis<number>('DEL', `${prefix}history:${device}`); }
export async function cachedJson<T>(name: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const key = `${prefix}public:${name}`;
  const source = await redis<string | null>('GET', key);
  if (source) return JSON.parse(source);
  const data = await load();
  await redis('SET', key, JSON.stringify(data), 'EX', ttl);
  return data;
}
