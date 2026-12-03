export function sourceIdentity(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  if (['www.zhihu.com', 'zhihu.com'].includes(url.hostname)) {
    const match = url.pathname.match(/^\/(?:question\/(\d+)\/)?answer\/(\d+)\/?$/);
    if (match) return { kind: 'answer', id: match[2], question: match[1], url: `https://www.zhihu.com/${match[1] ? `question/${match[1]}/` : ''}answer/${match[2]}` };
  }
  if (url.hostname === 'zhuanlan.zhihu.com') {
    const match = url.pathname.match(/^\/p\/(\d+)\/?$/);
    if (match) return { kind: 'article', id: match[1], question: undefined, url: `https://zhuanlan.zhihu.com/p/${match[1]}` };
  }
  return null;
}
