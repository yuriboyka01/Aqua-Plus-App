import { type ReactNode, useEffect, useRef, useState } from 'react';
import { animate, motion, useReducedMotion } from 'motion/react';
import { type LucideIcon, Search, X } from 'lucide-react';

export function PageHeading({ title, detail, actions, eyebrow }: {
  title: string; detail?: ReactNode; actions?: ReactNode; eyebrow?: string;
}) {
  const hasSummary = Boolean(eyebrow || detail);
  return <header className="operation-heading">
    <div>
      <h1>{title}</h1>
      {hasSummary && (
        <p>
          {eyebrow}
          {eyebrow && detail ? ' · ' : ''}
          {detail}
        </p>
      )}
    </div>
    {actions && <div className="operation-actions">{actions}</div>}
  </header>;
}

export function EmptyState({ title, children, action }: {
  icon?: LucideIcon; title: string; children: ReactNode; action?: ReactNode;
}) {
  return <div className="operation-empty">
    <div><h3>{title}</h3><p>{children}</p></div>
    {action}
  </div>;
}

export function SearchField({ value, onChange, label, placeholder }: {
  value: string; onChange: (value: string) => void; label: string; placeholder: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return <div className="operation-search">
    <Search aria-hidden="true" size={16} strokeWidth={1.5} />
    <input ref={input} type="search" aria-label={label} placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} />
    {value && <button type="button" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => { onChange(''); input.current?.focus(); }}><X size={16} strokeWidth={1.5} /></button>}
  </div>;
}

export function Count({ value }: { value: number }) {
  const reduceMotion = useReducedMotion();
  const [display, setDisplay] = useState(value);
  useEffect(() => {
    if (reduceMotion || display === value) return;
    const animation = animate(display, value, { duration: .38, ease: 'easeOut', onUpdate: setDisplay });
    return () => animation.stop();
  }, [value, reduceMotion]);

  return <span className="tabular-nums"><span className="sr-only">{value.toLocaleString('en-IN')}</span>
    <span aria-hidden="true">{Math.round(reduceMotion ? value : display).toLocaleString('en-IN')}</span>
  </span>;
}

export function WorkspaceSkeleton() {
  return <div className="workspace-skeleton" role="status" aria-label="Loading workspace">
    <span /><span /><span />
  </div>;
}

export function Reveal({ children, className }: { children: ReactNode; className?: string }) {
  const reduceMotion = useReducedMotion();
  return <motion.div className={className}
    initial={reduceMotion ? false : { opacity: 0, y: 5 }}
    animate={{ opacity: 1, y: 0 }} transition={{ duration: .18 }}>
    {children}
  </motion.div>;
}
