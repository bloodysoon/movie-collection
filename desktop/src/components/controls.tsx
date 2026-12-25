import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Select } from "@base-ui/react/select";
import { Dialog } from "@base-ui/react/dialog";
import { CaretUpDown, Check, CircleNotch, Star, X } from "@phosphor-icons/react";
import { cx, hueOf } from "~/lib/util";

export const Spinner = () => <CircleNotch className="spinner" weight="bold" aria-label="Loading" />;

/* ── Segmented control ───────────────────────────────────────── */

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: Array<{ value: T; label: string; icon?: ReactNode; badge?: number }>;
  onChange: (value: T) => void;
  className?: string;
}

export function Segmented<T extends string>({ label, value, options, onChange, className }: SegmentedProps<T>) {
  const root = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const element = root.current!;
    const measure = () => {
      const active = element.querySelector<HTMLElement>('[aria-checked="true"]');
      if (active) setThumb({ x: active.offsetLeft, width: active.offsetWidth });
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const child of element.querySelectorAll("button")) observer.observe(child);
    return () => observer.disconnect();
  }, [value]);

  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = (options.findIndex((o) => o.value === value) + step + options.length) % options.length;
    onChange(options[next].value);
    root.current?.querySelectorAll<HTMLElement>("button")[next].focus();
  };

  return (
    <div ref={root} role="radiogroup" aria-label={label} className={cx("segmented", className)} onKeyDown={onKeyDown}>
      {thumb && <span className="segmented-thumb" style={{ width: thumb.width, transform: `translateX(${thumb.x}px)` }} />}
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          onClick={() => option.value !== value && onChange(option.value)}
        >
          {option.icon}
          {option.label}
          {!!option.badge && <span className="count">{option.badge}</span>}
        </button>
      ))}
    </div>
  );
}

/* ── Pop-up button ───────────────────────────────────────────── */

interface PickProps<T extends string> {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  icon?: ReactNode;
  active?: boolean;
}

export function Pick<T extends string>({ label, value, options, onChange, icon, active }: PickProps<T>) {
  return (
    <Select.Root items={options} value={value} onValueChange={(next) => next !== null && onChange(next as T)}>
      <Select.Trigger className={cx("button button-quiet pick", active && "is-active")} aria-label={label}>
        {icon}
        <Select.Value />
        <CaretUpDown className="pick-caret" weight="bold" />
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner className="popup-layer" sideOffset={6} align="start" alignItemWithTrigger={false}>
          <Select.Popup className="menu menu-scroll">
            <Select.List>
              {options.map((option) => (
                <Select.Item key={option.value} value={option.value} className="menu-item">
                  <span className="menu-check"><Select.ItemIndicator><Check weight="bold" /></Select.ItemIndicator></span>
                  <Select.ItemText>{option.label}</Select.ItemText>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}

/* ── Star rating: five stars, half steps, stored as 0–10 ─────── */

export function Rating({ value, onChange }: { value: number | null; onChange: (value: number | null) => void }) {
  const [preview, setPreview] = useState<number | null>(null);
  const shown = preview ?? value ?? 0;

  const at = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return Math.min(10, Math.max(1, Math.ceil(((event.clientX - box.left) / box.width) * 10)));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = ["ArrowRight", "ArrowUp"].includes(event.key) ? 1 : ["ArrowLeft", "ArrowDown"].includes(event.key) ? -1 : 0;
    if (step) {
      event.preventDefault();
      const next = Math.min(10, Math.max(0, Math.round(value ?? 0) + step));
      onChange(next || null);
    }
    if (event.key === "Delete" || event.key === "Backspace") onChange(null);
  };

  return (
    <div className="rating">
      <div
        className="rating-stars"
        role="slider"
        tabIndex={0}
        aria-label="Your rating"
        aria-valuemin={0}
        aria-valuemax={10}
        aria-valuenow={value ?? 0}
        aria-valuetext={value ? `${value} out of 10` : "Not rated"}
        onPointerMove={(event) => setPreview(at(event))}
        onPointerLeave={() => setPreview(null)}
        onPointerUp={(event) => { const next = at(event); setPreview(null); onChange(next === value ? null : next); }}
        onKeyDown={onKeyDown}
      >
        <span className="rating-row">{[0, 1, 2, 3, 4].map((i) => <Star key={i} weight="fill" />)}</span>
        <span className="rating-row rating-fill" style={{ clipPath: `inset(0 ${100 - shown * 10}% 0 0)` }}>
          {[0, 1, 2, 3, 4].map((i) => <Star key={i} weight="fill" />)}
        </span>
      </div>
      <span className="rating-value">{shown ? shown : "Not rated"}</span>
    </div>
  );
}

/* ── Sheet ───────────────────────────────────────────────────── */

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  width?: number;
  children: ReactNode;
  footer?: ReactNode;
}

export function Sheet({ open, onClose, title, description, width = 440, children, footer }: SheetProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="scrim" />
        <Dialog.Popup className="sheet" style={{ width }}>
          <header className="sheet-header">
            <div>
              <Dialog.Title className="sheet-title">{title}</Dialog.Title>
              {description && <Dialog.Description className="sheet-description">{description}</Dialog.Description>}
            </div>
            <Dialog.Close className="round-button" aria-label="Close"><X weight="bold" /></Dialog.Close>
          </header>
          <div className="sheet-body">{children}</div>
          {footer && <footer className="sheet-footer">{footer}</footer>}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/* ── Small pieces ────────────────────────────────────────────── */

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {error ? <p className="field-error" role="alert">{error}</p> : hint && <p className="field-hint">{hint}</p>}
    </div>
  );
}

export function Avatar({ name, size = 36 }: { name: string | null | undefined; size?: number }) {
  return (
    <span
      className="avatar"
      aria-hidden
      style={{ width: size, height: size, fontSize: size * 0.42, "--hue": hueOf(name ?? "?") } as React.CSSProperties}
    >
      {name ? [...name][0].toUpperCase() : "?"}
    </span>
  );
}

export function Empty({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}
