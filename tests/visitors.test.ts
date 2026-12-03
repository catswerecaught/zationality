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


test('Cloudflare 代理仅在平台确认来源范围时转用原始 IP，直接伪造 CF 头无效', async () => {
  const { clientIP } = await import('../server/client-ip.js');
  const previous = process.env.VERCEL;
  process.env.VERCEL = '1';
  const req: any = { headers: { 'x-vercel-forwarded-for': '104.16.1.2', 'cf-connecting-ip': '203.0.113.9' }, socket: {} };
  try {
    assert.equal(clientIP(req), '203.0.113.9');
    req.headers['x-vercel-forwarded-for'] = '198.51.100.2';
    assert.equal(clientIP(req), '198.51.100.2');
    req.headers['x-vercel-forwarded-for'] = '2606:4700::1234';
    req.headers['cf-connecting-ip'] = '2001:0db8:0:0:0:0:0:1';
    assert.equal(clientIP(req), '2001:db8::1');
    req.headers['cf-connecting-ip'] = 'not-an-ip';
    assert.equal(clientIP(req), '2606:4700::1234');
  } finally { if (previous === undefined) delete process.env.VERCEL; else process.env.VERCEL = previous; }
});
