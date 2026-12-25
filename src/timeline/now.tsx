"use client";

import { useSyncExternalStore } from "react";
import type { Movie } from "@/types/movie";
import { formatDay, minutesOfDay, clock, span, thisMinute, today } from "./dates";
import { endingOf, known, runtimeOf } from "./history";
import { Icon } from "./icons";
import { useWatchLog } from "./log";
import { openLog } from "./sheets";
import { STATUS_NAMES, type Active } from "./types";
import { ActionMenu, Poster } from "./ui";

const everyFewSeconds = (tell: () => void) => { const timer = setInterval(tell, 5000); return () => clearInterval(timer); };
/** When what you started ends, kept up to date while it is on screen. */
export function useEnding(now: Active | undefined) {
  const minute = useSyncExternalStore(everyFewSeconds, thisMinute, thisMinute);
  return now ? endingOf(now.entry, now.episode?.minutes ?? runtimeOf(now.movie), minute) : null;
}

/** What is being watched right now, however many there are. */
export function NowWatching() {
  const { active, viewings } = useWatchLog();
  if (!active.length) return viewings.length ? <Ideas /> : null;
  return (
    <section className="ct-now" aria-label="Currently watching">
      {active.map((a) => <Card key={a.movie.id} now={a} />)}
    </section>
  );
}

function Card({ now }: { now: Active }) {
  const { entry, movie, episode, status } = now, ending = useEnding(now);
  const { complete, start, pause, openMovie, seasonsOf } = useWatchLog();
  const minutes = episode?.minutes ?? runtimeOf(movie), began = minutesOfDay(entry.started_at), waiting = entry.started_on === null;
  const what = episode ? `Season ${episode.season}, episode ${episode.number}` : [seasonsOf(movie.id) !== null ? "Series" : movie.year, minutes ? span(minutes) : null].filter(Boolean).join(" · ");
  const started = !waiting && [entry.started_on === today() && began !== null ? null : formatDay(entry.started_on!), began === null ? null : clock(began)].filter(Boolean).join(", ");
  return (
    <article>
      <button type="button" className="ct-plain" aria-label={`Open ${movie.title}`} onClick={() => openMovie(movie)}><Poster src={movie.poster} title={movie.title} width={42} /></button>
      <div>
        <h3>{movie.title}</h3>
        <p><em>{waiting ? "Up next" : STATUS_NAMES[status]}</em> · {what}</p>
        <p>{waiting ? known(episode?.title) ?? "Ready when you are" : ending ? `${ending.over ? "Was due to end" : "Ends"} ${ending.at} · started ${started}` : `Started ${started}`}</p>
      </div>
      {waiting && <button type="button" className="ct-btn is-round" aria-label={`Start: ${movie.title}`} title="Start watching" onClick={() => void start(movie)}><Icon name="play" /></button>}
      <button type="button" className="ct-btn is-done" aria-label={`Completed: ${movie.title}`} title="Completed" onClick={() => void complete(movie)}><Icon name="check" /><span>{waiting ? "Watched" : "Completed"}</span></button>
      <ActionMenu label={`More for ${movie.title}`} actions={[
        { icon: "log", label: "Log with details…", act: () => openLog({ movie, episodes: episode && [episode] }) },
        { icon: "pause", label: "Put on hold", act: () => void pause(movie, "on_hold") },
        { icon: "stop", label: "Drop", act: () => void pause(movie, "dropped") },
        { icon: "reel", label: seasonsOf(movie.id) === null ? "Open film" : "Open series", act: () => openMovie(movie) },
      ]} />
    </article>
  );
}

/** Nothing is on: a few things you planned to see, one press away. */
function Ideas() {
  const { movies, statusOf, start } = useWatchLog();
  const score = (m: Movie) => Number(m.imdb_rating) || 0;
  const ideas = movies.filter((m) => statusOf(m) === "on_hold" || statusOf(m) === "planned").sort((a, b) => Number(statusOf(b) === "on_hold") - Number(statusOf(a) === "on_hold") || score(b) - score(a)).slice(0, 6);
  if (!ideas.length) return null;
  return (
    <section className="ct-ideas" aria-label="Nothing playing">
      <p><b>Nothing playing.</b> Start something you planned:</p>
      <div>
        {ideas.map((movie) => (
          <button key={movie.id} type="button" className="ct-plain" title={`Start watching ${movie.title}`} aria-label={`Start watching ${movie.title}`} onClick={() => void start(movie)}>
            <Poster src={movie.poster} title={movie.title} width={30} /><Icon name="play" />
          </button>
        ))}
      </div>
    </section>
  );
}
