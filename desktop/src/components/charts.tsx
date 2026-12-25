import { useEffect, useRef, useState, type CSSProperties, type FocusEvent, type PointerEvent, type ReactNode } from "react";
import { formatDay, type Day } from "~/lib/dates";
import { reducedMotion } from "~/lib/motion";
import { cx, plural } from "~/lib/util";

/* ── Tooltip: any element with data-tip="value|label" inside ─── */

export function Tips({ children, className }: { children: ReactNode; className?: string }) {
  const [tip, setTip] = useState<{ x: number; y: number; value: string; label: string } | null>(null);
  const over = (event: PointerEvent | FocusEvent) => {
    const mark = (event.target as Element).closest<HTMLElement>("[data-tip]");
    if (!mark) { if (tip) setTip(null); return; }
    const [value, label] = mark.dataset.tip!.split("|");
    const box = mark.getBoundingClientRect();
    const x = Math.min(innerWidth - 110, Math.max(110, box.left + box.width / 2));
    if (tip?.x !== x || tip.y !== box.top || tip.value !== value || tip.label !== label) setTip({ x, y: box.top, value, label });
  };
  const hide = () => setTip(null);
  return (
    <div className={className} onPointerOver={over} onPointerLeave={hide} onFocus={over} onBlur={hide} onWheel={hide}>
      {children}
      {tip && <div className="tip" role="tooltip" style={{ left: tip.x, top: tip.y }}><b>{tip.value}</b>{tip.label && <span>{tip.label}</span>}</div>}
    </div>
  );
}

export function Panel({ title, note, span = 4, children, className }: { title: string; note?: ReactNode; span?: number; children: ReactNode; className?: string }) {
  return (
    <section className={cx("panel", className)} style={{ "--span": span } as CSSProperties}>
      <header><h2>{title}</h2>{note && <p>{note}</p>}</header>
      {children}
    </section>
  );
}

/** Counts up once, the first time it is seen. */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(() => (reducedMotion() ? value : 0));
  const from = useRef(shown);
  useEffect(() => {
    if (reducedMotion()) { setShown(value); return; }
    const start = performance.now(), first = from.current;
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - start) / 1100);
      from.current = Math.round(first + (value - first) * (1 - (1 - t) ** 4));
      setShown(from.current);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{shown.toLocaleString("en-US")}</>;
}

/* ── Columns: change over time, or a distribution ────────────── */

export interface Column { label: string; name?: string; value: number; onClick?: () => void; /** The same value, split into films and series. */ split?: [films: number, series: number]; /** Shown instead of the value and its unit. */ told?: string; /** Shown above the tallest column. */ top?: string }

export function Columns({ data, unit, mark }: { data: Column[]; unit: [string, string]; mark?: { at: number; text: string } }) {
  const most = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="columns" style={{ "--count": data.length } as CSSProperties}>
      <div className="columns-plot">
        {data.map((d, i) => {
          const Tag = d.onClick && d.value ? "button" : "div", told = d.told ?? plural(d.value, ...unit);
          return (
            <Tag key={d.label + i} type={Tag === "button" ? "button" : undefined} className="column" onClick={d.onClick} tabIndex={0}
              aria-label={`${d.name ?? d.label}: ${told}`} data-tip={`${told}|${d.name ?? d.label}`}>
              {d.value === most && <span className="column-value" style={{ bottom: `${(d.value / most) * 100}%` }}>{d.top ?? d.value}</span>}
              <span className="column-bar" data-split={d.split ? true : undefined} style={{ height: `${(d.value / most) * 100}%`, animationDelay: `${i * 22}ms` }}>
                {d.split && <>{d.split[1] > 0 && <i data-tone="two" style={{ flexGrow: d.split[1] }} />}{d.split[0] > 0 && <i data-tone="one" style={{ flexGrow: d.split[0] }} />}</>}
              </span>
            </Tag>
          );
        })}
        {mark && <span className="columns-mark" style={{ left: `${mark.at * 100}%` }}><small>{mark.text}</small></span>}
      </div>
      <div className="columns-axis" aria-hidden>{data.map((d, i) => <span key={d.label + i}>{d.label}</span>)}</div>
    </div>
  );
}

/* ── Ranking: names compared by length ───────────────────────── */

export function Ranking({ data, unit, onPick }: { data: Array<{ name: string; count: number; extra?: ReactNode }>; unit: [string, string]; onPick: (name: string) => void }) {
  const most = Math.max(1, ...data.map((d) => d.count));
  return (
    <ol className="ranking">
      {data.map((d, i) => (
        <li key={d.name}>
          <button type="button" onClick={() => onPick(d.name)} aria-label={`${d.name}, ${plural(d.count, ...unit)}`}>
            <span className="ranking-name">{d.name}</span>
            {d.extra}
            <span className="ranking-track"><span style={{ width: `${(d.count / most) * 100}%`, animationDelay: `${i * 40}ms` }} /></span>
            <span className="ranking-count">{d.count}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/* ── Heatmap: one square per day ─────────────────────────────── */

export function Heatmap({ days, counts, tell }: { days: Array<Day | null>; counts: Map<string | number, number>; /** What was watched that day, in words. */ tell: (day: Day) => string }) {
  const weeks = Math.ceil(days.length / 7);
  const months: Array<{ week: number; label: string }> = [];
  days.forEach((day, i) => {
    if (!day || !day.endsWith("-01")) return;
    const week = Math.floor(i / 7);
    if (week <= weeks - 3) months.push({ week, label: new Date(`${day}T12:00`).toLocaleDateString("en-US", { month: "short" }) });
  });
  const busy = days.filter((d) => d && counts.get(d)).length;
  return (
    <div className="heat" style={{ "--weeks": weeks } as CSSProperties}>
      <div className="heat-months" aria-hidden>{months.map((m) => <span key={m.week} style={{ gridColumnStart: m.week + 1 }}>{m.label}</span>)}</div>
      <div className="heat-days" role="img" aria-label={`Something was watched on ${plural(busy, "day")}`}>
        {days.map((day, i) => {
          if (!day) return <i key={i} data-empty />;
          const count = counts.get(day) ?? 0;
          return <i key={day} data-level={Math.min(4, count)} data-tip={`${count ? tell(day) : "Nothing"}|${formatDay(day)}`} />;
        })}
      </div>
      <p className="heat-key" aria-hidden>1<i data-level={1} /><i data-level={2} /><i data-level={3} /><i data-level={4} />4 or more</p>
    </div>
  );
}

/* ── One whole, split into parts ─────────────────────────────── */

export function Split({ parts }: { parts: Array<{ name: string; value: number; tone: "one" | "two" | "rest" }> }) {
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  if (!total) return null;
  return (
    <div className="split">
      <div className="split-bar">
        {parts.filter((p) => p.value).map((p) => (
          <span key={p.name} tabIndex={0} data-tone={p.tone} style={{ flexGrow: p.value }} aria-label={`${p.name}: ${p.value}`}
            data-tip={`${p.value}|${p.name}, ${Math.round((p.value / total) * 100)}%`} />
        ))}
      </div>
      <ul className="split-key">{parts.map((p) => <li key={p.name}><i data-tone={p.tone} />{p.name}<b>{p.value}</b></li>)}</ul>
    </div>
  );
}
