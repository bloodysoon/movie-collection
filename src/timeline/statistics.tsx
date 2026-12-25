"use client";

import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import type { Movie } from "@/types/movie";
import { dayNumber, fromNumber, longDay, MONTHS, span, WEEKDAYS } from "./dates";
import { franchiseSize } from "./franchises";
import { count, statistics } from "./history";
import { openViewing } from "./sheets";
import type { Item } from "./types";
import { cx, Poster, Select } from "./ui";

const monthName = (month: number) => `${MONTHS[month % 12]} ${Math.floor(month / 12)}`;
const dayMonth = (day: string) => { const d = fromNumber(dayNumber(day)); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`; };
const hoursOf = (minutes: number) => (minutes < 600 ? span(minutes) : `${Math.round(minutes / 60).toLocaleString("en-US")}h`);

export function Statistics({ items, movies, onFranchise, onGenre }: { items: Item[]; movies: Movie[]; onFranchise: (name: string) => void; onGenre: (name: string) => void }) {
  const s = useMemo(() => statistics(items, movies), [items, movies]);
  const years = useMemo(() => { const first = items[0]?.year, last = items.at(-1)?.year; return first === undefined || last === undefined ? [] : Array.from({ length: last - first + 1 }, (_, i) => first + i); }, [items]);
  const [chosen, setYear] = useState(""), year = years.includes(Number(chosen)) ? Number(chosen) : years.at(-1) ?? 0;
  const bestWeekday = s.weekdays.indexOf(Math.max(...s.weekdays)), total = s.weekdays.reduce((a, b) => a + b, 0);
  const word = s.episodes ? "viewing" : "film";
  return (
    <div className="ct-page-body ct-stats">
      <dl className="ct-tiles">
        <Tile label="Films watched" value={s.films} note={s.viewings > s.films ? `${count(s.viewings, "viewing")} in all` : undefined} />
        <Tile label="Time watching" value={`≈ ${hoursOf(s.minutes)}`} note={s.minutes >= 1440 ? `${(s.minutes / 1440).toFixed(1)} days, by official running times` : "By official running times"} />
        <Tile label="Episodes" value={s.episodes} />
        <Tile label="Seen again" value={s.again} note={total ? `${Math.round((s.again / total) * 100)}% of viewings` : undefined} />
        <Tile label="Average rating" value={s.average === null ? "–" : s.average.toFixed(1)} note={s.average === null ? "Nothing rated yet" : `${count(s.rated, "title")} rated`} />
        <Tile label="Best month" value={s.bestMonth ? monthName(s.bestMonth[0]).replace(/^(\w{3})\w*/, "$1") : "–"} note={s.bestMonth ? count(s.bestMonth[1], word) : undefined} />
        <Tile label="Favourite weekday" value={total ? WEEKDAYS[bestWeekday] : "–"} note={total ? `${Math.round((s.weekdays[bestWeekday] / total) * 100)}% of viewings` : undefined} />
        <Tile label="Longest run" value={count(s.streak, "day")} note={s.streak > 1 ? `${dayMonth(s.streakFrom!)} – ${dayMonth(s.streakTo!)}` : undefined} />
      </dl>

      <div className="ct-charts">
        <Panel title={`Month by month`} wide tool={years.length > 1 && <Select label="Year" value={String(year)} options={[...years].reverse().map((y) => [String(y), String(y)] as const)} onChange={setYear} />}>
          <Columns data={MONTHS.map((m, i) => ({ label: m.slice(0, 3), title: `${m} ${year}`, value: s.months.get(year * 12 + i) ?? 0 }))} unit={word} />
        </Panel>
        {years.length > 1 && <Panel title="Year by year"><Columns data={years.map((y) => ({ label: years.length > 9 ? `’${String(y).slice(2)}` : String(y), title: String(y), value: s.years.get(y) ?? 0 }))} unit={word} onPick={(i) => setYear(String(years[i]))} /></Panel>}
        <Panel title="Days of the week"><Columns data={WEEKDAYS.map((w, i) => ({ label: w.slice(0, 3), title: w, value: s.weekdays[i] }))} unit={word} /></Panel>
        {s.genres.length > 0 && <Panel title="Genres"><Bars data={s.genres.map((g) => ({ name: g.name, value: g.value, text: String(g.value), act: () => onGenre(g.name) }))} /></Panel>}
        {s.franchises.length > 0 && <Panel title="Franchises"><Bars data={s.franchises.slice(0, 8).map((f) => ({ name: f.name, value: f.value, max: Math.max(f.value, franchiseSize(f.name)), text: `${f.value} of ${Math.max(f.value, franchiseSize(f.name))}`, act: () => onFranchise(f.name) }))} /></Panel>}
      </div>

      {s.most.length > 0 && (
        <section className="ct-most">
          <h2>Seen most often</h2>
          <ol>{s.most.map(({ movie, times }) => {
            const last = items.findLast((i) => i.movie.id === movie.id)!;
            return <li key={movie.id}><button type="button" className="ct-plain" onClick={() => openViewing(last)}><Poster src={movie.poster} title={movie.title} width={104} /><b>{movie.title}</b><small>{count(times, "time")} · last {longDay(last.d).slice(5)}</small></button></li>;
          })}</ol>
        </section>
      )}
    </div>
  );
}

const Tile = ({ label, value, note }: { label: string; value: ReactNode; note?: string }) => (
  <div><dt>{label}</dt><dd><b>{typeof value === "number" ? value.toLocaleString("en-US") : value}</b>{note && <small>{note}</small>}</dd></div>
);
const Panel = ({ title, tool, wide, children }: { title: string; tool?: ReactNode; wide?: boolean; children: ReactNode }) => (
  <section className={cx("ct-panel", wide && "is-wide")}><header><h2>{title}</h2>{tool}</header>{children}</section>
);

function Columns({ data, unit, onPick }: { data: Array<{ label: string; title: string; value: number }>; unit: string; onPick?: (index: number) => void }) {
  const most = Math.max(1, ...data.map((d) => d.value)), dense = data.length > 14;
  return (
    <ol className={cx("ct-columns", dense && "is-dense")}>
      {data.map((d, i) => {
        const text = `${d.title}. ${count(d.value, unit)}`, inside = <><span className="ct-column-value">{dense && d.value !== most ? "" : d.value || ""}</span><i style={{ "--v": d.value / most } as CSSProperties} /><span aria-hidden="true">{d.label}</span></>;
        return <li key={d.title}>{onPick ? <button type="button" data-tip={text} aria-label={text} onClick={() => onPick(i)}>{inside}</button> : <div data-tip={text} role="img" aria-label={text}>{inside}</div>}</li>;
      })}
    </ol>
  );
}
function Bars({ data }: { data: Array<{ name: string; value: number; max?: number; text: string; act: () => void }> }) {
  const most = Math.max(1, ...data.map((d) => d.value));
  return (
    <ol className="ct-bars">
      {data.map((d) => (
        <li key={d.name}><button type="button" title={`Show only ${d.name}`} onClick={d.act}><span>{d.name}</span><small>{d.text}</small><i className={cx(d.max !== undefined && "has-track")}><i style={{ width: `${(d.value / (d.max ?? most)) * 100}%` }} /></i></button></li>
      ))}
    </ol>
  );
}
