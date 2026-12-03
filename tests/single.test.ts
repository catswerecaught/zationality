import { test } from 'node:test';
import assert from 'node:assert/strict';
import { querySchema } from '../server/domain.js';
import { singleCandidate } from '../server/single-source.js';
import { sourceIdentity } from '../server/source-url.js';
import { cacheKey, runPipeline } from '../server/pipeline.js';

test('候选数量仅支持4、5、6，单条模式验证来源而不是问题文字', () => {
  for (const count of [4, 5, 6]) assert.equal(querySchema.safeParse({ query: '测试问题', count }).success, true);
  for (const count of [3, 7, 8, 9, 10, 5.5]) assert.equal(querySchema.safeParse({ query: '测试问题', count }).success, false);
  assert.equal(querySchema.safeParse({ mode: 'single', source_text: '这是一个足够长的待分析回答，用于验证单条原文输入。' }).success, true);
  assert.equal(querySchema.safeParse({ mode: 'single' }).success, false);
  for (const answer_url of ['https://zhihu.com.evil.test/answer/1', 'http://www.zhihu.com/answer/1', 'https://www.zhihu.com/question/1', 'https://someone@www.zhihu.com/answer/1']) {
    assert.equal(querySchema.safeParse({ mode: 'single', answer_url }).success, false);
  }
  assert.equal(sourceIdentity('https://www.zhihu.com/question/1/answer/2?utm_source=test')?.id, '2');
});

test('链接严格匹配目标回答，不能用同问题下其他回答替代', async () => {
  const previousFetch = globalThis.fetch;
  const previous = process.env.ZHIHU_ACCESS_SECRET;
  process.env.ZHIHU_ACCESS_SECRET = 'test-secret';
  const calls: URL[] = [];
  globalThis.fetch = async url => {
    const target = new URL(String(url)); calls.push(target);
    return new Response(JSON.stringify({ Code: 0, Data: { Items: target.pathname.endsWith('question_answers')
      ? [{ Url: 'https://www.zhihu.com/question/1/answer/9', Summary: '这是另一条回答' }]
      : [{ Url: 'https://www.zhihu.com/answer/2?utm_source=test', ContentText: '目标回答内容', Title: '目标' }] } }));
  };
  try {
    const result = await singleCandidate({ answer_url: 'https://www.zhihu.com/question/1/answer/2' }, new AbortController().signal);
    assert.equal(result.id, '2'); assert.equal(result.excerpt, '目标回答内容'); assert.equal(calls.length, 2);
    globalThis.fetch = async () => new Response(JSON.stringify({ Code: 0, Data: { Items: [{ Url: 'https://www.zhihu.com/answer/9', Summary: '无关回答' }] } }));
    await assert.rejects(singleCandidate({ answer_url: 'https://www.zhihu.com/question/1/answer/2' }, new AbortController().signal), /粘贴正文/);
  } finally { globalThis.fetch = previousFetch; if (previous === undefined) delete process.env.ZHIHU_ACCESS_SECRET; else process.env.ZHIHU_ACCESS_SECRET = previous; }
});

test('粘贴正文单条分析仅调用两次模型，不召回、不排序，缓存按设备隔离', async () => {
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = 'test-key';
  const input = querySchema.parse({ mode: 'single', source_text: '在满足适用前提时，可以选择这个方案。这是一个主观意见，不包含需要核验的事实。' });
  const requests: any[] = [];
  globalThis.fetch = async (url, options) => {
    assert.match(String(url), /chat\/completions$/);
    requests.push(JSON.parse(String(options?.body)));
    const content = requests.length === 1 ? { core_claim: '在适用前提下选择方案', premises: ['满足适用前提'], fact_claims: [] } : { logic_score: 75, reality_score: 40, boundary_score: 65, passed_tags: [], flaw_tags: [], audit_summary: '给出了前提，但缺少客观事实依据。', fact_checks: [], annotations: [] };
    return new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(content) } }] }));
  };
  try {
    const report = await runPipeline(input, () => {}, new AbortController().signal, 'device-a');
    assert.equal(requests.length, 2); assert.equal(report.mode, 'single');
    assert.equal(report.requested_count, 1); assert.equal(report.audited_count, 1);
    assert.deepEqual(report.default_top3, []);
    assert.equal(report.all_results[0].excerpt, input.source_text);
    assert.equal(report.all_results[0].content_scope, 'pasted_text');
    assert.equal(report.warnings.some(w => w.includes('Top 3')), false);
    assert.equal(report.id, cacheKey(input, 'device-a'));
    assert.notEqual(cacheKey(input, 'device-a'), cacheKey(input, 'device-b'));
  } finally { globalThis.fetch = previousFetch; if (previousKey === undefined) delete process.env.DEEPSEEK_API_KEY; else process.env.DEEPSEEK_API_KEY = previousKey; }
});
