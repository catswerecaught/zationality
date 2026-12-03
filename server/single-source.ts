import { sourceIdentity } from './source-url.js';
import { createHash } from 'node:crypto';
import type { Candidate } from '../shared/types.js';
import { plainText } from './domain.js';
import { ServiceError, zhihu } from './providers.js';

export async function singleCandidate(input: { source_text?: string; answer_url?: string }, signal: AbortSignal): Promise<Candidate> {
  if (input.source_text) {
    return { id: createHash('sha256').update(input.source_text).digest('hex').slice(0, 24), title: '粘贴正文的单条分析', author: '用户提供原文', avatar: '', url: input.answer_url || '', excerpt: input.source_text, original_rank: 1, votes: null, edited_at: null, content_scope: 'pasted_text' };
  }
  const target = input.answer_url && sourceIdentity(input.answer_url);
  if (!target) throw new ServiceError('请输入有效的知乎回答或文章链接。', 'INVALID_SOURCE', 400);
  let items: any[] = [];
  if (target.question) {
    const raw = await zhihu('answers', { QuestionUrl: `https://www.zhihu.com/question/${target.question}`, Limit: 50 }, signal);
    items = raw.Data?.Items || [];
  }
  const match = (item: any) => {
    try { const found = sourceIdentity(String(item.Url)); return found?.kind === target.kind && found.id === target.id; } catch { return false; }
  };
  let item = items.find(match);
  if (!item || !plainText(item.ContentText || item.Summary).trim()) {
    const raw = await zhihu('search', { Query: target.url, Count: 10 }, signal);
    item = (raw.Data?.Items || []).find(match);
  }
  const excerpt = item && plainText(item.ContentText || item.Summary).trim();
  if (!excerpt) throw new ServiceError('未能获取这条原文的可分析内容，请切换到「粘贴正文」继续。', 'SOURCE_NOT_FOUND', 422);
  return { id: target.id, title: plainText(item.Title) || '知乎原文的单条分析', author: plainText(item.AuthorName) || '作者信息未提供', avatar: '', url: target.url, excerpt: excerpt.slice(0, 12000), original_rank: 1, votes: null, edited_at: null, content_scope: item.ContentText ? 'search_excerpt' : 'answer_summary' };
}
