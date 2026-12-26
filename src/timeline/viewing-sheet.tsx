"use client";

import { useMemo, useState } from "react";
import type { Movie } from "@/types/movie";
import { dayNumber, longDay, span } from "./dates";
import { franchiseOf } from "./franchises";
import { count, known, runs, runtimeOf, splitNames, toItems, whatOf, whenOf } from "./history";
import { Icon } from "./icons";
import { useWatchLog } from "./log";
import { closeViewing, jumpTo, openLog, openViewing, viewingSheet, type Spotted } from "./sheets";
import type { Item, Viewing } from "./types";
import { cx, Dialog, Poster, Score } from "./ui";

/** Everything about one evening with a film or a series. */
export function ViewingSheet() {
  const { open, item } = viewingSheet.use();
  return (
    <Dialog open={open} onClose={closeViewing} label={item?.movie.title ?? "Viewing"} className="is-viewing">
      {item && <Details key={item.key} spot={item} />}
    </Dialog>
  );
}

const Facts = ({ movie }: { movie: Movie }) => {
  const franchise = franchiseOf(movie.imdb_id), minutes = runtimeOf(movie);
  return (
    <>
      <p>{[movie.year, minutes ? span(minutes) : null, splitNames(movie.genre).slice(0, 3).join(", ")].filter(Boolean).join(" · ")}</p>
      {franchise && <p>{franchise.name}{franchise.setIn && ` · Set in ${franchise.setIn}`}</p>}
    </>
  );
};

function Details({ spot }: { spot: Spotted }) {
  const { viewings, forget, openMovie, movies } = useWatchLog();
  const [asking, setAsking] = useState(false);
  const all = useMemo(() => toItems(viewings.filter((v) => v.movie.id === spot.movie.id)), [viewings, spot.movie.id]);
  // The key changes once when a new viewing reaches the server, so the day is a second way to find it.
  const item = all.find((i) => i.key === spot.key) ?? all.find((i) => i.d === spot.d);
  const movie = movies.find((m) => m.id === spot.movie.id);
  if (!item || !movie) return <><h2>{spot.movie.title}</h2><p className="ct-hint">This viewing is no longer in your timeline.</p></>;

  const single = item.viewings.length === 1 ? item.viewings[0] : null, same = item.eps ? all.filter((i) => i.season === item.season) : all;
  const ids = item.viewings.flatMap((v) => v.entryId ?? []);
  const edit = (viewing: Viewing) => { closeViewing(); openLog({ movie, viewing }); };
  const remove = async () => { setAsking(false); if (same.length < 2) closeViewing(); await forget(ids); };

  return (
    <div className="ct-viewing">
      <Poster src={movie.poster} title={movie.title} width={200} />
      <div>
        <h2>{movie.title}</h2>
        <Facts movie={movie} />

        <p className="ct-when">{longDay(item.d)}</p>
        <p>{[item.eps ? whatOf(item) : null, whenOf(item), item.minutes && item.eps > 1 ? `≈ ${span(item.minutes)}` : null].filter(Boolean).join(" · ")}</p>
        {single?.startedOn && single.startedOn < single.day && <p>Started {longDay(dayNumber(single.startedOn))}</p>}
        {item.guess && <p>This is the day you marked it as watched.</p>}
        {(item.rating !== null || item.again) && <p className="ct-marks">{item.rating !== null && <Score value={item.rating} />}{item.again && <span><Icon name="again" />{item.nth > 1 && !item.eps ? `Time ${item.nth}` : "Seen before"}</span>}</p>}
        {single?.note && <p className="ct-note">{single.note}</p>}

        {!single && (
          <ol className="ct-parts">
            {item.viewings.map((v) => (
              <li key={v.key}>
                <button type="button" onClick={() => edit(v)} aria-label={`Edit episode ${v.episode!.number}`}>
                  <b>{v.episode!.number}</b><span>{known(v.episode!.title) ?? `Episode ${v.episode!.number}`}{v.note && <small>{v.note}</small>}</span>{v.rating !== null && <Score value={v.rating} />}<Icon name="edit" />
                </button>
              </li>
            ))}
          </ol>
        )}

        {same.length > 1 && (
          <>
            <h3>{item.eps ? `Season ${item.season}, every time` : `Seen ${count(same.length, "time")}`}</h3>
            <ol className="ct-dates">
              {[...same].reverse().map((i: Item) => (
                <li key={i.key}><button type="button" aria-current={i === item || undefined} onClick={() => { openViewing(i); jumpTo(i.d); }}>{longDay(i.d)}{i.eps > 0 && <span> · E{runs(i.numbers)}</span>}</button></li>
              ))}
            </ol>
          </>
        )}

        {asking ? (
          <div className="ct-ask" role="alertdialog" aria-label="Remove from timeline">
            <p>Remove {item.eps > 1 ? `these ${item.eps} episodes` : "this viewing"}? {item.eps ? "The series" : "The film"} stays in your collection.</p>
            <button type="button" className="ct-btn" onClick={() => setAsking(false)}>Keep</button>
            <button type="button" autoFocus className="ct-btn is-danger" onClick={() => void remove()}>Remove</button>
          </div>
        ) : (
          <div className={cx("ct-acts")}>
            {!single && <button type="button" className="ct-btn is-main" onClick={() => { closeViewing(); openLog({ movie, group: item.viewings }); }}><Icon name="edit" />Edit time for all</button>}
            {single && <button type="button" className="ct-btn is-main" onClick={() => edit(single)}><Icon name="edit" />{item.guess ? "Set the date" : "Edit"}</button>}
            <button type="button" className="ct-btn" onClick={() => { closeViewing(); openMovie(movie); }}>Open {item.eps ? "series" : "film"}</button>
            {ids.length > 0 && <button type="button" className="ct-btn" onClick={() => setAsking(true)}><Icon name="trash" />Remove</button>}
          </div>
        )}
      </div>
    </div>
  );
}
