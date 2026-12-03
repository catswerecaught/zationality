import './config.js';
import express from 'express';
import { querySchema, safeUrl } from './domain.js';
import { cacheKey, runPipeline } from './pipeline.js';
import { modelName, ServiceError, zhihu } from './providers.js';
import { cachedJson, clearReports, listReports, readOwnReport, readReport, rememberReport, saveReport } from './cache.js';
import { prefix, redis, redisConfigured } from './redis.js';
import { admit, RateError, usage, visitor } from './visitors.js';
import { randomUUID } from 'node:crypto';

export const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  if (req.path === '/api/zationality') {
    const route = typeof req.query.route === 'string' ? req.query.route : '';
    if (!/^(health|hot|quota|usage|reports(?:\/[a-f0-9]{24})?|analyze)$/.test(route)) { res.status(404).json({ error: '接口不存在' }); return; }
    req.url = `/api/${route}`;
  }
  next();
});
app.use(express.json({ limit: '64kb' }));
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['GET', 'HEAD'].includes(req.method)) {
    const origin = req.headers.origin;
    const expected = process.env.APP_ORIGIN || (process.env.VERCEL ? 'https://oceantie.top' : 'http://127.0.0.1:5173');
    if (!origin || origin !== expected || !req.is('application/json')) { res.status(403).json({ error: '仅允许本站访问' }); return; }
  }
  next();
});
const wrap = (fn: express.RequestHandler): express.RequestHandler => (req, res, next) => { Promise.resolve(fn(req, res, next)).catch(next); };
app.get('/api/health', (_req, res) => {
  res.json({ ok: !!process.env.DEEPSEEK_API_KEY && !!process.env.ZHIHU_ACCESS_SECRET && redisConfigured() && (process.env.VISITOR_SIGNING_SECRET?.length || 0) >= 32, deepseek_configured: !!process.env.DEEPSEEK_API_KEY, zhihu_configured: !!process.env.ZHIHU_ACCESS_SECRET, storage_configured: redisConfigured(), model: modelName() });
});
app.get('/api/usage', wrap(async (req, res) => { res.json(await usage(visitor(req, res))); }));
app.get('/api/hot', wrap(async (_req, res) => {
  const data = await cachedJson('hot', 300, () => zhihu('hot', { Limit: 8 }));
  const items = (data.Data?.Items ?? []).filter((i: any) => safeUrl(i.Url, true)).map(({ Title, Url, Summary }: any) => ({ Title, Url, Summary }));
  res.json({ items });
}));
// Visitors see their allowance; provider account quotas are private to the operator.
app.get('/api/quota', wrap(async (req, res) => {
  const data = await usage(visitor(req, res));
  res.json({ items: [{ APIID: 'zhihu_search', APIName: '今日可用分析次数', TotalQuota: 10, RemainingQuota: data.remaining, TotalUsed: 10 - data.remaining }], fetched_at: new Date().toISOString() });
}));
app.get('/api/reports', wrap(async (req, res) => { res.json({ items: await listReports(visitor(req, res).device) }); }));
app.delete('/api/reports', wrap(async (req, res) => { res.json({ deleted: await clearReports(visitor(req, res).device) }); }));
app.get('/api/reports/:id', wrap(async (req, res) => {
  const report = await readOwnReport(visitor(req, res).device, req.params.id);
  if (!report) { res.status(404).json({ error: '报告已过期或不属于当前设备' }); return; }
  res.json({ ...report, cache_hit: true });
}));
app.post('/api/analyze', wrap(async (req, res) => {
  const started = Date.now();
  const parsed = querySchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message ?? '请求参数无效' }); return; }
  if (!process.env.DEEPSEEK_API_KEY || !process.env.ZHIHU_ACCESS_SECRET) { res.status(503).json({ error: '分析服务尚未配置，请联系站点管理员。' }); return; }
  const identity = visitor(req, res);
  const input = { ...parsed.data, use_cache: true };
  const id = cacheKey(input, identity.device);
  let cached = await readReport(id);
  const token = randomUUID();
  const lockKey = `${prefix}run:${id}`;
  let locked = false;
  try {
    if (!cached) {
      locked = await redis('SET', lockKey, token, 'NX', 'EX', 295) === 'OK';
      if (!locked) { res.status(409).json({ error: '相同问题正在分析，请稍后再试；本次不计次数。' }); return; }
      // Another instance may have finished between the cache read and lock acquisition.
      cached = await readReport(id);
    }
    await admit(identity);
    res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    const send = (event: string, data: unknown) => { if (!res.destroyed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); };
    if (cached) {
      await rememberReport(identity.device, id);
      send('progress', { phase: 'rank', message: '已载入历史真实诊断，不重新调用模型', percent: 100, completed: cached.audited_count, total: cached.recalled_count });
      send('result', { ...cached, cache_hit: true }); res.end(); return;
    }
    const controller = new AbortController();
    let timedOut = false;
    const deadline = setTimeout(() => { timedOut = true; controller.abort(); }, Math.max(1000, 270000 - (Date.now() - started)));
    res.on('close', () => { if (!res.writableEnded) controller.abort(); });
    const heartbeat = setInterval(() => { if (!res.destroyed) res.write(': keep-alive\n\n'); }, 10000);
    try {
      const report = await runPipeline(input, p => send('progress', p), controller.signal, identity.device);
      try { await saveReport(report); await rememberReport(identity.device, id); }
      catch { report.warnings.push('报告未能保存到缓存，请保留当前页面。'); }
      send('result', report);
    } catch (error) {
      if (timedOut) send('error', { message: '本次分析超过时间上限，请稍后重试或减少候选数。', code: 'ANALYSIS_TIMEOUT' });
      else if (!controller.signal.aborted) send('error', { message: error instanceof ServiceError ? error.message : '分析未能完成，请稍后重试。', code: error instanceof ServiceError ? error.code : 'INTERNAL_ERROR' });
    } finally { clearInterval(heartbeat); clearTimeout(deadline); res.end(); }
  } finally {
    if (locked) await redis('EVAL', "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end", 1, lockKey, token).catch(() => {});
  }
}));
app.use('/api', (_req, res) => { res.status(404).json({ error: '接口不存在' }); });
app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (res.headersSent) { res.end(); return; }
  if (error instanceof RateError) res.setHeader('Retry-After', String(error.retryAfter));
  const malformed = error?.type === 'entity.parse.failed' || error?.type === 'entity.too.large';
  res.status(error instanceof ServiceError ? error.status : malformed ? 400 : 500).json({ error: error instanceof ServiceError ? error.message : malformed ? '请求格式无效' : '请求处理失败', code: error instanceof ServiceError ? error.code : 'INTERNAL_ERROR' });
});
export default app;
