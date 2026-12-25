"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { fromNumber, dayNumber, longDay, MONTHS, numberOf, today, WEEKDAYS } from "./dates";
import { DayList } from "./day-list";
import { brief, tallyOf } from "./history";
import { Icon } from "./icons";
import { jump } from "./sheets";
import type { Item } from "./types";
import { cx, Poster, Select } from "./ui";

let kept: number | null = null;

/** A month at a time; press a day to see its films. */
export function Calendar({ items }: { items: Item[] }) {
  const now = dayNumber(today());
  const [day, setDay] = useState(() => kept ?? now);
  const asked = jump.use(), answered = useRef(asked?.n), grid = useRef<HTMLDivElement>(null);
  const choose = (d: number) => { kept = d; setDay(d); };
  useEffect(() => { if (asked && asked.n !== answered.current) { answered.current = asked.n; kept = asked.day; setDay(asked.day); } }, [asked]);

  const days = useMemo(() => { const map = new Map<number, Item[]>(); for (const i of items) { const a = map.get(i.d); if (a) a.push(i); else map.set(i.d, [i]); } return map; }, [items]);
  const date = fromNumber(day), year = date.getUTCFullYear(), month = date.getUTCMonth(), first = numberOf(year, month, 1), size = numberOf(year, month + 1, 1) - first, lead = (((first + 3) % 7) + 7) % 7;
  const move = (count: number) => { const at = numberOf(year, month + count, 1), length = numberOf(year, month + count + 1, 1) - at; choose(at + Math.min(date.getUTCDate(), length) - 1); };
  const years = useMemo(() => { const from = items[0]?.year ?? fromNumber(now).getUTCFullYear(), to = Math.max(fromNumber(now).getUTCFullYear(), year); return Array.from({ length: to - Math.min(from, year) + 1 }, (_, i) => String(to - i)); }, [items, now, year]);
  const inMonth = useMemo(() => items.filter((i) => i.d >= first && i.d < first + size), [items, first, size]);

  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (step) { e.preventDefault(); choose(day + step); requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus()); }
    if (e.key === "PageUp" || e.key === "PageDown") { e.preventDefault(); move(e.key === "PageUp" ? -1 : 1); }
  };
  return (
    <div className="ct-split">
      <div className="ct-month">
        <header>
          <button type="button" className="ct-btn is-round" aria-label="Previous month" onClick={() => move(-1)}><Icon name="left" /></button>
          <Select label="Month" value={String(month)} options={MONTHS.map((m, i) => [String(i), m] as const)} onChange={(m) => move(Number(m) - month)} />
          <Select label="Year" value={String(year)} options={years.map((y) => [y, y] as const)} onChange={(y) => move((Number(y) - year) * 12)} />
          <button type="button" className="ct-btn is-round" aria-label="Next month" onClick={() => move(1)}><Icon name="right" /></button>
          <button type="button" className="ct-btn" onClick={() => choose(now)}>Today</button>
          <p>{brief(tallyOf(inMonth))}</p>
        </header>
        <div className="ct-week" aria-hidden="true">{WEEKDAYS.map((w) => <span key={w}>{w.slice(0, 3)}</span>)}</div>
        <div className="ct-grid" ref={grid} role="group" aria-label={`${MONTHS[month]} ${year}`} onKeyDown={onKey}>
          {Array.from({ length: size }, (_, i) => {
            const d = first + i, list = days.get(d) ?? [];
            return (
              <button key={d} type="button" style={i ? undefined : { gridColumnStart: lead + 1 }} tabIndex={d === day ? 0 : -1} aria-pressed={d === day} aria-label={`${longDay(d)}, ${brief(tallyOf(list)).toLowerCase()}`}
                className={cx(d === now && "is-today", d > now && "is-ahead", list.length > 0 && "has-films")} onClick={() => choose(d)}>
                <b>{i + 1}</b>
                <span className="ct-thumbs" style={{ "--n": Math.min(3, list.length) } as CSSProperties}>{list.slice(0, 3).map((x) => <Poster key={x.key} src={x.movie.poster} title={x.movie.title} width={42} />)}</span>
                {list.length > 3 && <em>+{list.length - 3}</em>}
              </button>
            );
          })}
        </div>
      </div>
      <DayList day={day} items={days.get(day) ?? []} />
    </div>
  );
}
