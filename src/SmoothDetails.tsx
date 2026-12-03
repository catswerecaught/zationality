import { useId, useState, type ReactNode } from 'react';
import AnimatedCollapse from './AnimatedCollapse';
export default function SmoothDetails({ summary, children, className = '' }: { summary: ReactNode; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return <div className={`smooth-details ${className}`} data-open={open}>
    <button type="button" className="smooth-summary" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>{summary}</button>
    <AnimatedCollapse open={open} id={id}><div className="smooth-details-content">{children}</div></AnimatedCollapse>
  </div>;
}
