import './config.js';
import type { Evidence } from '../shared/types.js';
import { plainText, safeUrl } from './domain.js';

export class ServiceError extends Error {
  constructor(message: string, public code = 'UPSTREAM_ERROR', public status = 502) { super(message); }
}
export function limiter(max: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (active >= max) await new Promise<void>(resolve => waiting.push(resolve));
    active++;
    try { return await task(); }
    finally { active--; waiting.shift()?.(); }
  };
}
const searchLimit = limiter(2);
const endpoints = { search: 'zhihu_search', global: 'global_search', hot: 'hot_list', answers: 'question_answers', quota: '../quota' } as const;
export async function zhihu(kind: keyof typeof endpoints, params: Record<string, string | number> = {}, signal?: AbortSignal): Promise<any> {
  if (!process.env.ZHIHU_ACCESS_SECRET) throw new ServiceError('知乎服务尚未配置，请联系站点管理员。', 'ZHIHU_NOT_CONFIGURED', 503);
  return searchLimit(async () => {
    const url = new URL(endpoints[kind], 'https://developer.zhihu.com/api/v1/content/');
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
    let response: Response;
    try {
      response = await fetch(url, { headers: { Authorization: `Bearer ${process.env.ZHIHU_ACCESS_SECRET}`, 'Content-Type': 'application/json', 'X-Request-Timestamp': String(Math.floor(Date.now() / 1000)) }, signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(45000)]) });
    } catch { throw new ServiceError(signal?.aborted ? '分析已取消' : '知乎连接失败或超时，请稍后重试。', signal?.aborted ? 'CANCELLED' : 'ZHIHU_NETWORK'); }
    const data = await response.json().catch(() => null);
    if (!response.ok || !data || data.Code !== 0) {
      const code = String(data?.Code ?? response.status);
      throw new ServiceError(['30001', '30002', '429'].includes(code) ? '知乎接口限流或额度不足，请稍后再试。' : '知乎服务暂不可用，请联系站点管理员或稍后再试。', `ZHIHU_${code}`);
    }
    return data;
  });
}
export async function globalSearch(claim: string, prefix: string, signal: AbortSignal): Promise<Evidence[]> {
  const response = await zhihu('global', { Query: claim, Count: 3 }, signal);
  return (response.Data?.Items ?? []).flatMap((item: any, index: number) => {
    const url = safeUrl(item.Url);
    if (!url) return [];
    if (new URL(url).hostname === 'zhihu.com' || new URL(url).hostname.endsWith('.zhihu.com')) return [];
    return [{ id: `${prefix}-g${index + 1}`, title: plainText(item.Title), url,
      snippet: plainText(item.ContentText).slice(0, 3500),
      published_at: Number(item.EditTime) > 0 ? new Date(Number(item.EditTime) * 1000).toISOString() : null,
      provider: 'zhihu_global' as const }];
  });
}
const modelLimit = limiter(3);
export const modelName = () => process.env.DEEPSEEK_MODEL || 'deepseek-flash';
export async function deepseek(system: string, input: unknown, opts: { json?: boolean; signal: AbortSignal }) {
  if (!process.env.DEEPSEEK_API_KEY) throw new ServiceError('分析服务尚未配置，请联系站点管理员。', 'DEEPSEEK_NOT_CONFIGURED', 503);
  return modelLimit(async () => {
    opts.signal.throwIfAborted();
    let response: Response;
    try {
      response = await fetch(`${(process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/$/, '')}/chat/completions`, {
        method: 'POST', signal: AbortSignal.any([opts.signal, AbortSignal.timeout(150000)]),
        headers: { Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: modelName(), thinking: { type: 'disabled' }, max_tokens: 5000,
          messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(input) }],
          ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
        }),
      });
    } catch {
      throw new ServiceError(opts.signal.aborted ? '分析已取消' : 'DeepSeek 连接失败或超时，请检查网络。', opts.signal.aborted ? 'CANCELLED' : 'DEEPSEEK_NETWORK');
    }
    let data: any;
    try { data = await response.json(); } catch { throw new ServiceError('DeepSeek 返回了无效响应。', 'DEEPSEEK_PROTOCOL'); }
    if (!response.ok || data.error) {
      const status = response.status;
      throw new ServiceError(status === 401 ? 'DeepSeek API Key 无效。' : status === 402 ? 'DeepSeek 余额不足。' : status === 429 ? 'DeepSeek 请求受限，请稍后再试。' : `DeepSeek 请求失败（${status}），请检查模型与服务状态。`, `DEEPSEEK_${status}`);
    }
    if (data.choices?.[0]?.finish_reason !== 'stop') throw new ServiceError('DeepSeek 未完整输出本次诊断，未采用截断结果。', 'INCOMPLETE_DIAGNOSIS');
    const message = data.choices?.[0]?.message;
    if (typeof message?.content !== 'string' || !message.content.trim()) throw new ServiceError('DeepSeek 未返回有效诊断。', 'EMPTY_DIAGNOSIS');
    return message;
  });
}
export function parseModelJson(content: string): unknown {
  const cleaned = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(cleaned); }
  catch { throw new ServiceError('模型输出不符合 JSON 协议，已排除该条诊断。', 'INVALID_DIAGNOSIS'); }
}
