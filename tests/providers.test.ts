import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { deepseek, modelName } from '../server/providers.js';
import { cacheKey, PIPELINE_VERSION } from '../server/pipeline.js';
import { querySchema } from '../server/domain.js';

test('DeepSeek 拆解与评分请求不携带联网工具，即使传入旧的 web 标记', async () => {
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.DEEPSEEK_API_KEY;
  const requests: any[] = [];
  process.env.DEEPSEEK_API_KEY = 'test-only-key';
  globalThis.fetch = async (_url, options) => {
    requests.push(JSON.parse(String(options?.body)));
    return new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '{"result":"ok"}' } }] }), { status: 200 });
  };
  try {
    const legacyOptions = { web: true, json: true, signal: new AbortController().signal };
    await deepseek('只输出 JSON', { excerpt: '测试片段' }, legacyOptions);
    assert.equal(requests.length, 1);
    assert.equal('tools' in requests[0], false);
    assert.equal('tool_choice' in requests[0], false);
    assert.equal('web_search_options' in requests[0], false);
    assert.deepEqual(requests[0].response_format, { type: 'json_object' });
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = previousKey;
  }
});

test('知乎单一搜索策略不复用旧的 DeepSeek 联网分析缓存', () => {
  const input = querySchema.parse({ query: '测试问题', count: 5, use_cache: true });
  const oldKey = createHash('sha256').update(JSON.stringify(['1.0.2', modelName(), input.query, input.count, ''])).digest('hex').slice(0, 24);
  assert.equal(PIPELINE_VERSION, '1.1.0');
  assert.notEqual(cacheKey(input), oldKey);
});

test('知乎公共能力直接调用 HTTP API，编码参数并使用服务端 Bearer 和时间戳', async () => {
  const { zhihu } = await import('../server/providers.js');
  const previousFetch = globalThis.fetch;
  const previous = process.env.ZHIHU_ACCESS_SECRET;
  process.env.ZHIHU_ACCESS_SECRET = 'test-secret';
  const requests: { url: URL; options: RequestInit | undefined }[] = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: new URL(String(url)), options });
    return new Response(JSON.stringify({ Code: 0, Data: { Items: [] } }));
  };
  try {
    await zhihu('search', { Query: '健康 & 科学', Count: 10 });
    await zhihu('global', { Query: '客观事实', Count: 3 });
    await zhihu('answers', { QuestionUrl: 'https://www.zhihu.com/question/123', Limit: 5 });
    await zhihu('hot', { Limit: 8 });
    await zhihu('quota');
    assert.equal(requests[0].url.searchParams.get('Query'), '健康 & 科学');
    assert.deepEqual(requests.map(r => r.url.pathname), ['/api/v1/content/zhihu_search', '/api/v1/content/global_search', '/api/v1/content/question_answers', '/api/v1/content/hot_list', '/api/v1/quota']);
    const headers = requests[0].options?.headers as Record<string, string>;
    assert.equal(headers.Authorization, 'Bearer test-secret');
    assert.ok(Math.abs(Number(headers['X-Request-Timestamp']) - Date.now() / 1000) < 5);
    globalThis.fetch = async () => new Response(JSON.stringify({ Code: 30001, Message: 'secret upstream details' }));
    await assert.rejects(zhihu('hot'), /限流或额度不足/);
  } finally { globalThis.fetch = previousFetch; if (previous === undefined) delete process.env.ZHIHU_ACCESS_SECRET; else process.env.ZHIHU_ACCESS_SECRET = previous; }
});
