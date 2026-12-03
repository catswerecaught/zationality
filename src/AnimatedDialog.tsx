import { useEffect, useRef, type ReactNode } from 'react';
import { usePresence } from './AnimatedPresence';
export default function AnimatedDialog({ open, onClose, titleId, children, className = '' }: { open: boolean; onClose: () => void; titleId: string; children: ReactNode; className?: string }) {
  const { mounted, visible } = usePresence(open);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (mounted && !dialog.current?.open) dialog.current?.showModal();
  }, [mounted]);
  if (!mounted) return null;
  return <dialog ref={dialog} className={`method-dialog animated-dialog ${className}`} data-visible={visible} aria-labelledby={titleId}
    onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>{children}</dialog>;
}
