import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayWindow, visitor, hashIdentity } from '../server/visitors.js';

test('北京时间每日零点重置，与服务器时区无关', () => {
  assert.deepEqual(dayWindow(Date.parse('2026-12-03T15:59:59Z')), { day: '2026-12-03', reset: Date.parse('2026-12-03T16:00:00Z') / 1000 });
  assert.equal(dayWindow(Date.parse('2026-12-03T16:00:00Z')).day, '2026-12-04');
});
test('签名设备 cookie 保持身份，伪造签名被替换，Vercel 只信任受保护 IP 头', () => {
  const env = { ...process.env };
  process.env.VISITOR_SIGNING_SECRET = 'test-'.repeat(10);
  process.env.VERCEL = '1';
  const cookies: string[] = [];
  const req: any = { headers: { 'x-vercel-forwarded-for': '203.0.113.2', 'x-forwarded-for': '1.2.3.4' }, socket: {} };
  const res: any = { append: (_name: string, value: string) => cookies.push(value) };
  try {
    const first = visitor(req, res);
    assert.equal(first.ip, hashIdentity('ip:203.0.113.2'));
    assert.match(cookies[0], /HttpOnly; SameSite=Lax.*Secure/);
    req.headers.cookie = cookies[0].split(';')[0];
    assert.deepEqual(visitor(req, res), first);
    assert.equal(cookies.length, 1);
    req.headers.cookie += 'forged';
    assert.notEqual(visitor(req, res).device, first.device);
    delete req.headers['x-vercel-forwarded-for'];
    assert.throws(() => visitor(req, res), /无法确认访问来源/);
  } finally { process.env = env; }
});
