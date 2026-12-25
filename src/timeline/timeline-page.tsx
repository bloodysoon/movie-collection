"use client";

import { useDeferredValue, useEffect, useMemo, useRef, type ReactNode } from "react";
import { Activity } from "./activity";
import { Calendar } from "./calendar";
import { dayNumber, fromNumber, MONTHS, today } from "./dates";
import { franchiseOf } from "./franchises";
import { activeFilters, count, filterViewings, NO_FILTERS, splitNames, tallyOf, toItems, type Filters } from "./history";
import { Icon } from "./icons";
import { useWatchLog } from "./log";
import { MapView } from "./map-view";
import { NowWatching } from "./now";
import { openLog } from "./sheets";
import { Statistics } from "./statistics";
import { createStore } from "./store";
import { STATUS_NAMES, type Status } from "./types";
import { Popover } from "./ui";

const MODES = [["wall", "Timeline"], ["map", "Cinema Map"], ["calendar", "Calendar"], ["activity", "Activity"], ["stats", "Statistics"]] as const;
type Mode = (typeof MODES)[number][0];
/** Coming back from a film finds everything as it was. */
const view = createStore<{ mode: Mode; filters: Filters }>({ mode: "wall", filters: NO_FILTERS });
const show = (mode: Mode) => view.set({ ...view.get(), mode });
const filter = (changes: Partial<Filters>) => view.set({ ...view.get(), filters: { ...view.get().filters, ...changes } });
const clear = () => view.set({ ...view.get(), filters: NO_FILTERS });

export function TimelinePage() {
  const { ready, viewings, movies, statusOf, needsUpdate, offline, refresh, openSetup } = useWatchLog();
  const { mode, filters } = view.use();

  // Typing stays quick however long the history is.
  const settled = useDeferredValue(filters);
  const items = useMemo(() => toItems(filterViewings(viewings, settled, statusOf)), [viewings, settled, statusOf]);
  const tally = useMemo(() => tallyOf(items), [items]);
  const narrowed = filters.q.trim() !== "" || activeFilters(filters) > 0;

  const root = useRef<HTMLElement>(null), tabs = useRef<HTMLDivElement>(null);
  const turn = (step: number) => {
    const next = MODES[(MODES.findIndex(([m]) => m === mode) + step + MODES.length) % MODES.length][0];
    show(next); tabs.current?.querySelector<HTMLElement>(`[data-mode=${next}]`)?.focus();
  };

  const blank = !ready ? null : viewings.length === 0 ? (
    <Blank title="Your history starts here" action={<button type="button" className="ct-btn is-main" onClick={() => openLog()}><Icon name="plus" />Log your first film</button>}>
      Press Completed on something you are watching, or log a film you saw long ago. It takes its place here.
    </Blank>
  ) : items.length === 0 ? (
    <Blank title="Nothing matches" action={<button type="button" className="ct-btn" onClick={clear}>Clear filters</button>}>No viewing in your history fits this search and these filters.</Blank>
  ) : null;

  return (
    <section className="ct ct-timeline" ref={root} aria-label="Timeline" aria-busy={!ready}>
      <header className="ct-top">
        <div>
          <h1>Timeline</h1>
          <p className="ct-totals">
            {!ready ? <span>Opening your history…</span> : <>
              <span><b>{tally.films.toLocaleString("en-US")}</b> {tally.films === 1 ? "film" : "films"}</span>
              <span><b>{tally.viewings.toLocaleString("en-US")}</b> {tally.viewings === 1 ? "viewing" : "viewings"}</span>
              {(tally.episodes > 0 || filters.type === "series") && <span><b>{tally.episodes.toLocaleString("en-US")}</b> {tally.episodes === 1 ? "episode" : "episodes"}</span>}
              <span title="Added up from official running times"><b>≈ {Math.round(tally.minutes / 60).toLocaleString("en-US")}</b> hours</span>
            </>}
          </p>
        </div>
        <div className="ct-tools">
          <label className="ct-find"><Icon name="search" /><input type="search" placeholder="Search history" aria-label="Search your history" value={filters.q} onChange={(e) => filter({ q: e.target.value })} /></label>
          <Popover className="ct-filters" triggerClass={`ct-btn${activeFilters(filters) ? " is-lit" : ""}`} label="Filters" trigger={<><Icon name="filter" /><span>Filters</span>{activeFilters(filters) > 0 && <b>{activeFilters(filters)}</b>}</>}>
            {() => <FilterForm filters={filters} onChange={filter} onClear={clear} results={tally.viewings + tally.episodes} />}
          </Popover>
          <button type="button" className="ct-btn is-main" onClick={() => openLog()}><Icon name="plus" /><span>Log</span></button>
        </div>
      </header>

      <div className="ct-modes">
        <div role="tablist" aria-label="View" ref={tabs} onKeyDown={(e) => { const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (step) { e.preventDefault(); turn(step); } }}>
          {MODES.map(([m, name]) => <button key={m} type="button" role="tab" data-mode={m} aria-selected={m === mode} tabIndex={m === mode ? 0 : -1} onClick={() => show(m)}>{name}</button>)}
        </div>
        {narrowed && <Chips filters={filters} onChange={filter} onClear={clear} />}
      </div>

      {ready && offline && <Notice action={<button type="button" className="ct-btn" onClick={() => void refresh()}>Try again</button>}>Can’t reach the server. This is your history as this device last saw it.</Notice>}
      {ready && !offline && needsUpdate && <Notice action={openSetup && <button type="button" className="ct-btn" onClick={openSetup}>How to turn on sync</button>}>Your history is kept on this device only. Sync and series need a one-time database update.</Notice>}

      <NowWatching />

      <div className={`ct-body is-${mode}`} role="tabpanel" aria-label={MODES.find(([m]) => m === mode)![1]}>
        {!ready ? <Loading /> : mode === "wall" || mode === "map" ? <MapView key={mode} kind={mode} items={items}>{blank}</MapView>
          : mode === "calendar" ? <Calendar items={items} />
          : blank ?? (mode === "activity" ? <Activity items={items} /> : <Statistics items={items} movies={movies} onFranchise={(franchise) => { filter({ franchise }); show("wall"); }} onGenre={(genre) => { filter({ genre }); show("wall"); }} />)}
      </div>
      <Bubble root={root} />
    </section>
  );
}

const Blank = ({ title, action, children }: { title: string; action: ReactNode; children: ReactNode }) => <div className="ct-blank"><h2>{title}</h2><p>{children}</p>{action}</div>;
const Notice = ({ action, children }: { action?: ReactNode; children: ReactNode }) => <div className="ct-notice" role="status"><Icon name="warn" /><p>{children}</p>{action}</div>;
const Loading = () => <div className="ct-loading" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} />)}</div>;

/* ── Filters ── */

const day = (value: string) => { const d = fromNumber(dayNumber(value)); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}`; };
const TYPES = [["", "Films and series"], ["film", "Films"], ["series", "Series"]] as const, AGAIN = [["", "First and repeat"], ["first", "First time"], ["again", "Seen again"]] as const;

function Chips({ filters: f, onChange, onClear }: { filters: Filters; onChange: (changes: Partial<Filters>) => void; onClear: () => void }) {
  const chips: Array<[string, Partial<Filters>]> = [];
  if (f.q.trim()) chips.push([`“${f.q.trim()}”`, { q: "" }]);
  if (f.type) chips.push([TYPES.find(([v]) => v === f.type)![1], { type: "" }]);
  if (f.status) chips.push([STATUS_NAMES[f.status], { status: "" }]);
  if (f.genre) chips.push([f.genre, { genre: "" }]);
  if (f.franchise) chips.push([f.franchise, { franchise: "" }]);
  if (f.again) chips.push([AGAIN.find(([v]) => v === f.again)![1], { again: "" }]);
  if (f.rating) chips.push([`Rated ${f.rating}+`, { rating: "" }]);
  if (f.from || f.to) chips.push([f.from && f.to ? `${day(f.from)} – ${day(f.to)}` : f.from ? `Since ${day(f.from)}` : `Until ${day(f.to)}`, { from: "", to: "" }]);
  if (f.yearFrom || f.yearTo) chips.push([`Released ${f.yearFrom && f.yearTo ? `${f.yearFrom}–${f.yearTo}` : f.yearFrom ? `since ${f.yearFrom}` : `until ${f.yearTo}`}`, { yearFrom: "", yearTo: "" }]);
  return (
    <div className="ct-chips" aria-label="Active filters">
      {chips.map(([name, off]) => <button key={name} type="button" aria-label={`Remove filter ${name}`} onClick={() => onChange(off)}>{name}<Icon name="x" /></button>)}
      {chips.length > 1 && <button type="button" className="is-clear" onClick={onClear}>Clear all</button>}
    </div>
  );
}

function FilterForm({ filters: f, onChange, onClear, results }: { filters: Filters; onChange: (changes: Partial<Filters>) => void; onClear: () => void; results: number }) {
  const { movies, viewings } = useWatchLog();
  // Only what would find something.
  const { genres, franchises, years } = useMemo(() => {
    const seen = new Set(viewings.map((v) => v.movie.id)), mine = movies.filter((m) => seen.has(m.id));
    return {
      genres: [...new Set(mine.flatMap((m) => splitNames(m.genre)))].sort(), franchises: [...new Set(mine.flatMap((m) => franchiseOf(m.imdb_id)?.name ?? []))].sort(),
      years: [...new Set(mine.flatMap((m) => m.year ?? []))].sort((a, b) => b - a).map(String),
    };
  }, [movies, viewings]);
  const pick = <K extends keyof Filters>(label: string, key: K, options: ReadonlyArray<readonly [string, string]>) => (
    <label>{label}<select value={f[key]} onChange={(e) => onChange({ [key]: e.target.value } as Partial<Filters>)}>{options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></label>
  );
  const any = (list: string[], name = "Any") => [["", name] as const, ...list.map((v) => [v, v] as const)];
  return (
    <>
      <label className="is-title">Title<input type="search" value={f.q} placeholder="Any" onChange={(e) => onChange({ q: e.target.value })} /></label>
      {pick("Show", "type", TYPES)}
      {pick("Status", "status", [["", "Any"], ...(Object.entries(STATUS_NAMES) as Array<[Status, string]>)])}
      {pick("Genre", "genre", any(genres))}
      {franchises.length > 0 && pick("Franchise", "franchise", any(franchises))}
      {pick("Viewing", "again", AGAIN)}
      {pick("Your rating", "rating", [["", "Any"], ...[10, 9, 8, 7, 6, 5].map((n) => [String(n), n === 10 ? "10" : `${n} and up`] as const)])}
      <div className="is-pair" role="group" aria-label="Watched between"><span>Watched</span>
        <input type="date" aria-label="From" max={f.to || today()} value={f.from} onChange={(e) => onChange({ from: e.target.value })} />
        <input type="date" aria-label="To" min={f.from || undefined} max={today()} value={f.to} onChange={(e) => onChange({ to: e.target.value })} />
      </div>
      <div className="is-pair" role="group" aria-label="Released between"><span>Released</span>
        <select aria-label="From year" value={f.yearFrom} onChange={(e) => onChange({ yearFrom: e.target.value })}>{any(years, "Any").map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
        <select aria-label="To year" value={f.yearTo} onChange={(e) => onChange({ yearTo: e.target.value })}>{any(years, "Any").map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
      </div>
      <footer><span role="status">{count(results, "viewing")}</span><button type="button" className="ct-btn" onClick={onClear}>Clear</button></footer>
    </>
  );
}

/** The words that appear over a day or a column. */
function Bubble({ root }: { root: React.RefObject<HTMLElement | null> }) {
  const bubble = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = root.current!, tip = bubble.current!;
    const show = (e: Event) => {
      const target = (e.target as HTMLElement).closest<HTMLElement>("[data-tip]");
      tip.hidden = !target;
      if (!target) return;
      tip.textContent = target.dataset.tip!;
      const r = target.getBoundingClientRect(), b = box.getBoundingClientRect(), w = tip.offsetWidth;
      tip.style.left = `${Math.max(8, Math.min(b.width - w - 8, r.left - b.left + r.width / 2 - w / 2))}px`;
      tip.style.top = `${Math.max(4, r.top - b.top - tip.offsetHeight - 7)}px`;
    };
    const hide = () => { tip.hidden = true; };
    box.addEventListener("pointerover", show); box.addEventListener("focusin", show); box.addEventListener("pointerleave", hide); box.addEventListener("scroll", hide, true);
    return () => { box.removeEventListener("pointerover", show); box.removeEventListener("focusin", show); box.removeEventListener("pointerleave", hide); box.removeEventListener("scroll", hide, true); };
  }, [root]);
  return <div ref={bubble} className="ct-bubble" hidden aria-hidden="true" />;
}
