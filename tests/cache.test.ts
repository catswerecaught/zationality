import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readOwnReport, saveReport, clearReports } from '../server/cache.js';
import { reportTTL } from '../server/redis.js';

test('Redis 报告保存有过期时间，访客清空仅删除自己的历史入口', async () => {
  const previousFetch = globalThis.fetch;
  const env = { ...process.env };
  const commands: any[][] = [];
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';
  process.env.REPORT_TTL_SECONDS = '604800';
  globalThis.fetch = async (_url, options) => {
    const cmd = JSON.parse(String(options?.body)); commands.push(cmd);
    return new Response(JSON.stringify({ result: cmd[0] === 'ZSCORE' ? null : 'OK' }));
  };
  try {
    await saveReport({ id: '0123456789abcdef01234567' } as any);
    assert.deepEqual(commands[0].slice(-2), ['EX', 604800]);
    assert.equal(await readOwnReport('alice', '0123456789abcdef01234567'), null);
    assert.equal(commands.some(cmd => cmd[0] === 'GET'), false);
    await clearReports('alice');
    assert.deepEqual(commands.at(-1), ['DEL', 'zationality:v2:history:alice']);
    process.env.REPORT_TTL_SECONDS = '0'; assert.equal(reportTTL(), 604800);
  } finally { globalThis.fetch = previousFetch; process.env = env; }
});
