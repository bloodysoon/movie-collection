"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { hueOf, resized } from "./poster";

export const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(" ");

export function Poster({ src, title, width }: { src?: string | null; title: string; width: number }) {
  // Sharp on most screens without a second download when it is drawn at a similar size elsewhere
  const url = resized(src, width <= 42 ? 84 : width <= 110 ? 220 : 400);
  const [broken, setBroken] = useState<string | null>(null);
  if (!url || broken === url) return <span className="ct-poster is-blank" style={{ width, "--ct-hue": hueOf(title) } as CSSProperties}>{width > 60 && <span>{title}</span>}</span>;
  // eslint-disable-next-line @next/next/no-img-element -- shared with the desktop app, and the host already resizes
  return <span className="ct-poster" style={{ width }}><img src={url} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBroken(url)} /></span>;
}

export function Dialog({ open, onClose, label, className, children }: { open: boolean; onClose: () => void; label: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), pressed = useRef(false);
  useEffect(() => {
    const dialog = ref.current!;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={ref} className={cx("ct ct-dialog", className)} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }} onClose={() => { if (open && !ref.current?.open) onClose(); /* not if it was opened again meanwhile */ }}
      onKeyDown={(e) => { if (e.key === "Escape") e.stopPropagation(); }}
      onPointerDown={(e) => { pressed.current = e.target === e.currentTarget; }} onClick={(e) => { if (pressed.current && e.target === e.currentTarget) onClose(); }}>
      <div className="ct-card">
        {children}
        <button type="button" className="ct-btn is-round ct-close" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
      </div>
    </dialog>
  );
}

/** A button with something that opens next to it. Closes when you click elsewhere or press Escape. */
export function Popover({ trigger, triggerClass, label, className, align = "end", children }: {
  trigger: ReactNode; triggerClass?: string; label?: string; className?: string; align?: "start" | "end"; children: (close: () => void) => ReactNode;
}) {
  const id = useId(), panel = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    if (!open) return;
    const b = button.current!.getBoundingClientRect(), p = panel.current!, edge = 10;
    p.style.top = "0px"; p.style.left = "0px"; p.style.maxHeight = "";
    const w = p.offsetWidth, below = innerHeight - b.bottom - edge - 6, above = b.top - edge - 6, up = p.offsetHeight > below && above > below;
    p.style.maxHeight = `${up ? above : below}px`;
    p.style.left = `${Math.max(edge, Math.min(innerWidth - w - edge, align === "end" ? b.right - w : b.left))}px`;
    p.style.top = `${up ? b.top - 6 - Math.min(p.offsetHeight, above) : b.bottom + 6}px`;
  }, [open, align]);
  return (
    <>
      <button ref={button} type="button" className={triggerClass} aria-label={label} title={label} aria-expanded={open} popoverTarget={id}>{trigger}</button>
      <div ref={panel} id={id} popover="auto" className={cx("ct ct-pop", className)} onKeyDown={(e) => { if (e.key === "Escape") e.stopPropagation(); }}
        onToggle={(e) => setOpen(e.newState === "open")}>
        {open && children(() => document.getElementById(id)?.hidePopover())}
      </div>
    </>
  );
}

export interface Action { icon: IconName; label: string; act: () => void; danger?: boolean }
export function ActionMenu({ label, actions }: { label: string; actions: Action[] }) {
  return (
    <Popover trigger={<Icon name="dots" />} triggerClass="ct-btn is-round" label={label} className="ct-menu">
      {(close) => actions.map((a) => (
        <button key={a.label} type="button" className={cx(a.danger && "is-danger")} onClick={() => { close(); a.act(); }}><Icon name={a.icon} />{a.label}</button>
      ))}
    </Popover>
  );
}

export function Segmented<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: ReadonlyArray<readonly [T, string]>; onChange: (value: T) => void }) {
  return (
    <div className="ct-seg" role="group" aria-label={label}>
      {options.map(([v, name]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{name}</button>)}
    </div>
  );
}

export function Select({ label, value, options, onChange }: { label: string; value: string; options: ReadonlyArray<readonly [string, string]>; onChange: (value: string) => void }) {
  return (
    <span className="ct-select">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select>
      <Icon name="down" />
    </span>
  );
}

/** One to ten. Pressing the chosen number again clears it. */
export function RatingPicker({ value, onChange }: { value: number | null; onChange: (value: number | null) => void }) {
  const row = useRef<HTMLDivElement>(null), whole = value === null ? 0 : Math.round(value);
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = Math.min(10, Math.max(1, whole + step));
    onChange(next); row.current?.querySelectorAll("button")[next - 1]?.focus();
  };
  return (
    <div ref={row} className="ct-rating" role="radiogroup" aria-label="Your rating" onKeyDown={onKey}>
      {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
        <button key={n} type="button" role="radio" aria-checked={n === whole} aria-label={`${n} out of 10`} className={cx(n <= whole && "is-on")} tabIndex={n === (whole || 1) ? 0 : -1}
          onClick={() => onChange(n === whole ? null : n)}>{n}</button>
      ))}
    </div>
  );
}

export const Score = ({ value }: { value: number }) => <span className="ct-score"><Icon name="star" />{value}</span>;
