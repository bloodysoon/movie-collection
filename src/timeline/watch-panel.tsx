"use client";

import { useMemo, useState, type ReactNode } from "react";
import type { Movie } from "@/types/movie";
import { clock, dayNumber, formatDay, minutesOfDay, today } from "./dates";
import { count, known } from "./history";
import { Icon } from "./icons";
import { useWatchLog } from "./log";
import { useSeason } from "./log-sheet";
import { useEnding } from "./now";
import { openLog, openViewing, spotOf } from "./sheets";
import { STATUS_NAMES, type Viewing } from "./types";
import { ActionMenu, cx, Score, Select, type Action } from "./ui";

/** Newest first. */
const useMine = (movie: Movie) => {
  const { viewings } = useWatchLog();
  return useMemo(() => viewings.filter((v) => v.movie.id === movie.id).reverse(), [viewings, movie.id]);
};

/** On a film's own page: where you are with it, and what to do next. */
export function WatchStatus({ movie, menu = true, children }: { movie: Movie; menu?: boolean; children?: ReactNode }) {
  const { statusOf, seasonsOf, active, start, complete, watched, pause, plan, ready } = useWatchLog();
  const status = statusOf(movie), seasons = seasonsOf(movie.id), now = active.find((a) => a.movie.id === movie.id), mine = useMine(movie), ending = useEnding(now);
  if (!ready) return <section className="ct ct-watch" aria-busy="true" />;

  const began = now && minutesOfDay(now.entry.started_at), waiting = now && now.entry.started_on === null;
  const episode = now?.episode && `Season ${now.episode.season}, episode ${now.episode.number}`;
  const actions: Action[] = [
    { icon: "log", label: "Log with details…", act: () => openLog({ movie, episodes: now?.episode && [now.episode] }) },
    ...(status !== "on_hold" && status !== "completed" ? [{ icon: "pause", label: "Put on hold", act: () => void pause(movie, "on_hold") } as const] : []),
    ...(status !== "dropped" && status !== "completed" ? [{ icon: "stop", label: "Drop", act: () => void pause(movie, "dropped") } as const] : []),
    ...(status !== "planned" ? [{ icon: "save", label: "Back to Watchlist", act: () => void plan(movie) } as const] : []),
  ];
  return (
    <section className="ct ct-watch" aria-label="Status">
      <div>
          <h2 className={cx((status === "watching" || status === "rewatching") && "is-on")}>{waiting ? "Up next" : STATUS_NAMES[status]}</h2>
          {now && <p>{[episode, !waiting && `started ${formatDay(now.entry.started_on!)}${began == null ? "" : `, ${clock(began)}`}`, ending && `${ending.over ? "was due to end" : "ends"} ${ending.at}`].filter(Boolean).join(", ")}</p>}
          {!now && status === "planned" && <p>On your Watchlist</p>}
      </div>
      <div className="ct-acts">
          {now && !waiting
            ? <button type="button" className="ct-btn is-main" onClick={() => void complete(movie)}><Icon name="check" />Completed</button>
            : <button type="button" className={cx("ct-btn", status !== "completed" && "is-main")} onClick={() => void start(movie)}><Icon name={status === "completed" ? "again" : "play"} />{status === "completed" ? "Watch again" : status === "on_hold" || (seasons !== null && mine.length) ? "Continue" : "Start watching"}</button>}
          {!now && status !== "completed" && seasons === null && <button type="button" className="ct-btn" onClick={() => void watched(movie)}><Icon name="check" />Watched</button>}
          {!now && status === "completed" && <button type="button" className="ct-btn" onClick={() => openLog({ movie })}><Icon name="log" />Log a viewing</button>}
          {waiting && <button type="button" className="ct-btn" onClick={() => void complete(movie)}><Icon name="check" />Watched</button>}
        {menu && <ActionMenu label="More" actions={actions} />}
        {children}
      </div>
    </section>
  );
}

/** Every time you saw it. Nothing for a film you have not seen, or for a series. */
export function WatchTimes({ movie, title }: { movie: Movie; title?: string }) {
  const mine = useMine(movie), { seasonsOf } = useWatchLog();
  if (!mine.length || seasonsOf(movie.id) !== null) return null;
  return <section className="ct ct-watched">{title && <h2>{title}</h2>}<ul className="ct-times">{mine.map((v) => <li key={v.key}><Time viewing={v} /></li>)}</ul></section>;
}

/** Seasons and episodes. Nothing for a film. */
export function WatchEpisodes({ movie }: { movie: Movie }) {
  const { seasonsOf, active, synced, needsUpdate, openSetup } = useWatchLog(), seasons = seasonsOf(movie.id), mine = useMine(movie);
  if (seasons === null) return null;
  return (
    <section className="ct ct-watched" aria-label="Episodes">
      <h2>Episodes</h2>
      {synced ? <Episodes movie={movie} seasons={seasons} mine={mine} upNext={active.find((a) => a.movie.id === movie.id)?.episode?.season} />
        : !needsUpdate ? <p className="ct-hint">Loading episodes…</p>
        : <p className="ct-hint">Episodes appear here after a one-time database update.{openSetup && <button type="button" className="ct-link" onClick={openSetup}>How to update</button>}</p>}
    </section>
  );
}

const Time = ({ viewing: v }: { viewing: Viewing }) => (
  <button type="button" onClick={() => openViewing(spotOf(v, dayNumber(v.day)))} title={v.entryId === undefined ? "Approximate date: the day you marked it as watched" : undefined}>
    {v.entryId === undefined && "≈ "}{formatDay(v.day)}{v.start !== null && <small>{clock(v.start)}</small>}{v.rating !== null && <Score value={v.rating} />}{v.again && <Icon name="again" />}
  </button>
);

function Episodes({ movie, seasons, mine, upNext }: { movie: Movie; seasons: number; mine: Viewing[]; upNext?: number }) {
  const { episodesOf, loadSeason, watched, start } = useWatchLog();
  const [chosen, setSeason] = useState<number | null>(null), season = chosen ?? upNext ?? mine.find((v) => v.episode)?.episode?.season ?? 1;
  const { failed, retry } = useSeason(movie, season, loadSeason), now = today();
  const list = episodesOf(movie.id).filter((e) => e.season === season);
  const times = useMemo(() => { const map = new Map<number, Viewing[]>(); for (const v of mine) if (v.episode) { const a = map.get(v.episode.id); if (a) a.push(v); else map.set(v.episode.id, [v]); } return map; }, [mine]);
  const out = list.filter((e) => !e.aired_on || e.aired_on <= now), left = out.filter((e) => !times.has(e.id)), seen = list.length - list.filter((e) => !times.has(e.id)).length;
  return (
    <div className="ct-season">
      <header>
        <Select label="Season" value={String(season)} options={Array.from({ length: seasons }, (_, i) => [String(i + 1), `Season ${i + 1}`] as const)} onChange={(v) => setSeason(Number(v))} />
        {list.length > 0 && <p>{seen} of {count(list.length, "episode")}</p>}
        {left.length > 1 && <button type="button" className="ct-btn" onClick={() => void watched(movie, left)}><Icon name="check" />{seen ? "Watched the rest" : "Watched the season"}</button>}
      </header>
      {list.length > 0 && <div className="ct-meter" role="progressbar" aria-label={`Season ${season}`} aria-valuemin={0} aria-valuemax={list.length} aria-valuenow={seen}><i style={{ width: `${(seen / list.length) * 100}%` }} /></div>}
      {!list.length && <p className="ct-hint">{failed ? <>The list of episodes didn’t load. <button type="button" className="ct-link" onClick={retry}>Try again</button></> : "Loading episodes…"}</p>}
      <ol>
        {list.map((e) => {
          const seenAt = times.get(e.id), ahead = !!e.aired_on && e.aired_on > now, name = known(e.title) ?? `Episode ${e.number}`;
          return (
            <li key={e.id} className={cx(seenAt && "is-seen", ahead && "is-ahead")}>
              <b>{e.number}</b><span>{name}<small>{ahead ? `Airs ${formatDay(e.aired_on!)}` : seenAt ? `${formatDay(seenAt[0].day)}${seenAt.length > 1 ? ` · ${count(seenAt.length, "time")}` : ""}` : known(e.aired_on) && formatDay(e.aired_on!)}</small></span>
              {seenAt?.[0].rating != null && <Score value={seenAt[0].rating} />}
              {!ahead && <button type="button" className="ct-btn is-round" aria-label={`Start episode ${e.number}`} title="Start watching" onClick={() => void start(movie, e)}><Icon name="play" /></button>}
              {!ahead && (seenAt
                ? <button type="button" className="ct-btn is-round is-seen" aria-label={`Episode ${e.number}, seen. Open`} title="Seen. Open" onClick={() => openViewing(spotOf(seenAt[0], dayNumber(seenAt[0].day)))}><Icon name="check" /></button>
                : <button type="button" className="ct-btn is-round" aria-label={`Mark episode ${e.number} as watched`} title="Watched" onClick={() => void watched(movie, [e])}><Icon name="check" /></button>)}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
