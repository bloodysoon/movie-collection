"use client";

import { useState } from "react";
import { dayOf, longDay, span } from "./dates";
import { brief, known, tallyOf, whatOf, whenOf } from "./history";
import { Icon } from "./icons";
import { openLog, openViewing } from "./sheets";
import type { Item } from "./types";
import { Poster, Score } from "./ui";

/** One day: what was watched, in order. Several episodes stay together until you open them. */
export function DayList({ day, items }: { day: number; items: Item[] }) {
  const tally = tallyOf(items);
  return (
    <section className="ct-day" aria-live="polite">
      <header>
        <h2>{longDay(day)}</h2>
        <p>{brief(tally)}{tally.minutes > 0 && ` · ≈ ${span(tally.minutes)}`}</p>
      </header>
      {items.length > 0
        ? <ol className="ct-list">{items.map((i) => <Row key={i.key} item={i} />)}</ol>
        : <button type="button" className="ct-btn" onClick={() => openLog({ day: dayOf(day) })}><Icon name="plus" />Log a viewing for this day</button>}
    </section>
  );
}

function Row({ item }: { item: Item }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button type="button" className="ct-row" onClick={() => openViewing(item)}>
        <Poster src={item.movie.poster} title={item.movie.title} width={42} />
        <span className="ct-row-main">
          <b>{item.movie.title}</b><small>{whatOf(item)}</small>
          <small>{whenOf(item)}{item.again && <><Icon name="again" /><span className="ct-sr">Seen before</span></>}{item.rating !== null && <Score value={item.rating} />}</small>
        </span>
      </button>
      {item.eps > 1 && <button type="button" className="ct-btn is-round ct-turn" aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} episodes`} onClick={() => setOpen(!open)}><Icon name="down" /></button>}
      {open && <ol className="ct-sub">{item.viewings.map((v) => <li key={v.key}><b>{v.episode!.number}</b>{known(v.episode!.title) ?? `Episode ${v.episode!.number}`}</li>)}</ol>}
    </li>
  );
}
