import { useState } from 'react';
import { ArrowUpRight, FileText, Link2, X } from 'lucide-react';
import AnimatedDialog from './AnimatedDialog';
import AnimatedCollapse from './AnimatedCollapse';
export type SingleInput = { mode: 'single'; answer_url?: string; source_text?: string };
export default function SingleAnalysisDialog({ open, onClose, onAnalyze }: { open: boolean; onClose: () => void; onAnalyze: (input: SingleInput) => void }) {
  const [tab, setTab] = useState<'link' | 'text'>('link');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (tab === 'text' && text.trim().length < 20) { setError('请粘贴至少 20 个字符的正文。'); return; }
    if (tab === 'link' && !/^https:\/\/(?:(?:www\.)?zhihu\.com\/(?:question\/\d+\/)?answer\/\d+\/?|zhuanlan\.zhihu\.com\/p\/\d+\/?)(?:\?[^#]*)?(?:#.*)?$/.test(url.trim())) { setError('请输入完整的知乎回答或文章链接。'); return; }
    setError('');
    onAnalyze({ mode: 'single', ...(tab === 'link' ? { answer_url: url.trim() } : { source_text: text.trim() }) });
    onClose();
  }
  return <AnimatedDialog open={open} onClose={onClose} titleId="single-analysis-title" className="single-dialog">
    <div className="modal-header"><span className="eyebrow">ONE ANSWER, ONE ANALYSIS</span><button className="icon-button" onClick={onClose} aria-label="关闭单条分析"><X size={20}/></button></div>
    <h2 id="single-analysis-title">让这一条论证，经得起检验。</h2>
    <p>提供原文，直接分析逻辑、事实与适用前提。</p>
    <div className="source-tabs" role="tablist" aria-label="原文输入方式"><span className="source-tab-indicator" data-tab={tab}/><button type="button" role="tab" aria-selected={tab === 'link'} aria-controls="source-link-panel" id="source-link-tab" onClick={() => { setTab('link'); setError(''); }}><Link2 size={16}/>原文链接</button><button type="button" role="tab" aria-selected={tab === 'text'} aria-controls="source-text-panel" id="source-text-tab" onClick={() => { setTab('text'); setError(''); }}><FileText size={16}/>粘贴正文</button></div>
    <form onSubmit={submit}>
      <AnimatedCollapse open={tab === 'link'}><div className="source-panel" id="source-link-panel" role="tabpanel" aria-labelledby="source-link-tab"><label htmlFor="single-source-url">知乎回答或文章链接</label><input id="single-source-url" type="url" disabled={tab !== 'link'} placeholder="https://www.zhihu.com/question/…/answer/…" value={url} maxLength={1000} onChange={e => { setUrl(e.target.value); setError(''); }}/><p className="source-note">链接模式分析接口提供的原文片段。若无法读取，请切换到粘贴正文。</p></div></AnimatedCollapse>
      <AnimatedCollapse open={tab === 'text'}><div className="source-panel" id="source-text-panel" role="tabpanel" aria-labelledby="source-text-tab"><label htmlFor="single-source-text">粘贴原文正文</label><textarea id="single-source-text" disabled={tab !== 'text'} placeholder="将想核查的回答粘贴到这里…" value={text} maxLength={12000} rows={7} onChange={e => { setText(e.target.value); setError(''); }}/><p className="source-note">仅分析你提供的文字，不自动补全文本。<span>{text.length.toLocaleString()} / 12,000</span></p></div></AnimatedCollapse>
      <AnimatedCollapse open={!!error}><p className="inline-error" role="alert">{error}</p></AnimatedCollapse>
      <div className="single-dialog-actions"><span>本次分析使用 1 次额度</span><button type="submit" className="primary-button">分析这条原文<ArrowUpRight size={17}/></button></div>
    </form>
  </AnimatedDialog>;
}
