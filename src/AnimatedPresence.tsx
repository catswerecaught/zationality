import { useEffect, useRef, useState, type ReactNode } from 'react';

export function usePresence(open: boolean) {
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let frame = 0;
    let nextFrame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (open) {
      setMounted(true);
      frame = requestAnimationFrame(() => { nextFrame = requestAnimationFrame(() => setVisible(true)); });
    } else {
      setVisible(false);
      timer = setTimeout(() => setMounted(false), 320);
    }
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(nextFrame); clearTimeout(timer); };
  }, [open]);
  return { mounted, visible };
}
export default function AnimatedPresence({ show, children, className = '' }: { show: boolean; children: ReactNode; className?: string }) {
  const { mounted, visible } = usePresence(show);
  const retained = useRef(children);
  if (show) retained.current = children;
  if (!mounted) return null;
  return <div className={`motion-presence ${className}`} data-visible={visible} aria-hidden={!show} inert={!show}><div className="motion-inner">{show ? children : retained.current}</div></div>;
}
