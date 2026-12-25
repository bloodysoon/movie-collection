"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { dayNumber, dayOf, fromNumber, longDay, MONTHS, numberOf, span, today } from "./dates";
import { DayList } from "./day-list";
import { brief, count, statistics, tallyOf, type Tally } from "./history";
import { jump } from "./sheets";
import type { Item } from "./types";
import { cx, Segmented, Select } from "./ui";

let kept: { year: number; day: number | null; by: "count" | "time" } | null = null;

/** A year of days, darker where more was watched. */
export function Activity({ items }: { items: Item[] }) {
  const now = dayNumber(today()), thisYear = fromNumber(now).getUTCFullYear();
  const [view, setView] = useState(() => kept ?? { year: items.at(-1)?.year ?? thisYear, day: items.at(-1)?.d ?? null, by: "count" as const });
  const put = (changes: Partial<typeof view>) => setView((v) => (kept = { ...v, ...changes }));
  const asked = jump.use(), answered = useRef(asked?.n), grid = useRef<HTMLDivElement>(null), scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { if (asked && asked.n !== answered.current) { answered.current = asked.n; setView((v) => (kept = { ...v, day: asked.day, year: fromNumber(asked.day).getUTCFullYear() })); } }, [asked]);
  const { year, by } = view, day = view.day !== null && fromNumber(view.day).getUTCFullYear() === year ? view.day : null;

  const years = useMemo(() => { const from = Math.min(items[0]?.year ?? thisYear, year); return Array.from({ length: Math.max(thisYear, year) - from + 1 }, (_, i) => Math.max(thisYear, year) - i); }, [items, thisYear, year]);
  const inYear = useMemo(() => items.filter((i) => i.year === year), [items, year]);
  const days = useMemo(() => { const map = new Map<number, Item[]>(); for (const i of inYear) { const a = map.get(i.d); if (a) a.push(i); else map.set(i.d, [i]); } return map; }, [inYear]);
  const tallies = useMemo(() => new Map<number, Tally>([...days].map(([d, list]) => [d, tallyOf(list)])), [days]);
  const facts = useMemo(() => statistics(inYear, []), [inYear]);

  const amount = (t?: Tally) => (!t ? 0 : by === "count" ? t.viewings + t.episodes : t.minutes);
  // Steps follow your own year, so a quiet year is still readable.
  const steps = useMemo(() => {
    const all = [...tallies.values()].map((t) => (by === "count" ? t.viewings + t.episodes : t.minutes)).sort((a, b) => a - b), at = (k: number) => all[Math.floor((all.length - 1) * k)] ?? 1;
    const raw = by === "count" ? [1, 2, Math.max(3, at(0.85)), Math.max(5, at(0.95))] : [1, 100, Math.max(170, at(0.8)), Math.max(260, at(0.94))];
    return raw.map((v, i) => Math.max(v, i));
  }, [tallies, by]);
  const shade = (value: number) => (value <= 0 ? 0 : steps.filter((s) => value >= s).length || 1);

  const first = numberOf(year, 0, 1), size = numberOf(year + 1, 0, 1) - first, lead = (((first + 3) % 7) + 7) % 7, weeks = Math.ceil((size + lead) / 7);
  // On a phone the year is wider than the screen; begin at the day that is chosen, or at the latest one.
  useEffect(() => { const box = scroller.current; if (box) box.scrollLeft = (((day ?? facts.bestDay?.[0] ?? now) - first + lead) / 7 / weeks) * box.scrollWidth - box.clientWidth * 0.6; // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the year changes
  }, [year]);
  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    put({ day: Math.max(first, Math.min(first + size - 1, (day ?? first) + step)) });
    requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus());
  };
  const start = day ?? facts.bestDay?.[0] ?? first;
  return (
    <div className="ct-page-body ct-activity">
      <header>
        <Select label="Year" value={String(year)} options={years.map((y) => [String(y), String(y)] as const)} onChange={(y) => put({ year: Number(y), day: null })} />
        <Segmented label="Colour by" value={by} options={[["count", "Viewings"], ["time", "Time"]] as const} onChange={(v) => put({ by: v })} />
        <p>{facts.days.size ? <>{count(facts.days.size, "day")} with something on{facts.streak > 1 && <> · {facts.streak} in a row at best</>}</> : `Nothing in ${year}`}</p>
      </header>
      <div className="ct-year" ref={scroller}>
        <div className="ct-heat" style={{ gridTemplateColumns: `auto repeat(${weeks}, minmax(0, 1fr))` }} ref={grid} role="group" aria-label={`Viewing activity in ${year}`} onKeyDown={onKey}>
          {MONTHS.map((m, i) => <span key={m} className="ct-heat-month" style={{ gridColumn: `${Math.floor((numberOf(year, i, 1) - first + lead) / 7) + 2} / span 4` }}>{m.slice(0, 3)}</span>)}
          {["Mon", "Wed", "Fri", "Sun"].map((w, i) => <span key={w} className="ct-heat-day" style={{ gridRow: i * 2 + 2 }}>{w}</span>)}
          {Array.from({ length: size }, (_, i) => {
            const d = first + i, t = tallies.get(d), text = `${longDay(d)}. ${t ? `${brief(t)}${t.minutes ? ` · ≈ ${span(t.minutes)}` : ""}` : "Nothing watched"}`;
            return <button key={d} type="button" data-tip={text} aria-label={text} aria-pressed={d === day} tabIndex={d === start ? 0 : -1} className={cx(`is-${shade(amount(t))}`, d === now && "is-today")}
              style={{ gridColumn: Math.floor((i + lead) / 7) + 2, gridRow: ((i + lead) % 7) + 2 }} onClick={() => put({ day: d })} />;
          })}
        </div>
      </div>
      <p className="ct-legend" aria-hidden="true">{by === "count" ? "Fewer" : "Less"}{[0, 1, 2, 3, 4].map((n) => <i key={n} className={`is-${n}`} />)}{by === "count" ? "More viewings" : "More time"}</p>
      {day !== null ? <DayList key={dayOf(day)} day={day} items={days.get(day) ?? []} /> : inYear.length > 0 && <p className="ct-hint">Choose a day to see what you watched.</p>}
    </div>
  );
}
