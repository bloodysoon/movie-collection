"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { LEVELS, Surface, type Level, type Scene } from "./canvas/engine";
import { describe, Reel } from "./canvas/reel";
import { Wall } from "./canvas/wall";
import { dayNumber, dayOf, longDay, today } from "./dates";
import { brief, whatOf, whenOf } from "./history";
import { Icon } from "./icons";
import { jump, openViewing } from "./sheets";
import type { Item } from "./types";
import { Poster, Segmented } from "./ui";

/** Where each view was left, for as long as the app is open. */
const left = new Map<string, { level: Level; day: number }>();
const calm = () => document.documentElement.hasAttribute("data-calm") || (!document.documentElement.hasAttribute("data-motion") && matchMedia("(prefers-reduced-motion: reduce)").matches);

/** The map and the wall: one canvas, the bar that steers it, and the card at the pointer. */
export function MapView({ kind, items, children }: { kind: "map" | "wall"; items: Item[]; children?: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null), tip = useRef<HTMLDivElement>(null), surface = useRef<Surface | null>(null), scene = useRef<Scene | null>(null);
  const [bar, setBar] = useState<{ level: Level; label: string; brief: string }>({ level: 2, label: "", brief: "" });
  const [hover, setHover] = useState<Item | null>(null), [said, setSaid] = useState("");
  const asked = jump.use(), answered = useRef(jump.get()?.n);

  useLayoutEffect(() => {
    let shown = "";
    const view = new Surface(canvas.current!, {
      hover: (item, x, y) => {
        setHover(item);
        const card = tip.current;
        if (item && card) { card.style.left = `${x + 300 > view.W ? x - 288 : x + 18}px`; card.style.top = `${Math.max(8, Math.min(view.H - 130, y - 30))}px`; }
      },
      open: openViewing,
      moved: () => {
        const now = view.scene;
        if (!now || !view.items.length) return;
        const r = now.range(), key = `${now.level}|${r.label}|${r.from}|${r.to}|${view.items.length}`;
        if (key === shown) return;
        shown = key;
        setBar({ level: now.level, label: r.label, brief: brief(view.tally(r.from, r.to)) });
      },
      calm,
    });
    const made: Scene = kind === "map" ? new Reel(view) : new Wall(view);
    surface.current = view; scene.current = made;
    view.use(made);
    // A theme can change while the page is open.
    const themes = new MutationObserver(() => view.recolor()), scheme = matchMedia("(prefers-color-scheme: dark)"), recolor = () => view.recolor();
    themes.observe(document.documentElement, { attributes: true }); scheme.addEventListener("change", recolor);
    void document.fonts?.ready.then(() => view.wake());
    return () => {
      if (view.items.length) left.set(kind, { level: made.level, day: made.focus() });
      themes.disconnect(); scheme.removeEventListener("change", recolor); view.destroy(); surface.current = scene.current = null;
    };
  }, [kind]);

  const placed = useRef(false);
  useLayoutEffect(() => { placed.current = false; }, [kind]);
  useLayoutEffect(() => {
    const view = surface.current, now = scene.current;
    if (!view || !now) return;
    view.set(items);
    if (placed.current || !items.length) return;
    placed.current = true;
    const before = left.get(kind), years = items.at(-1)!.year - items[0].year;
    view.calm = true;
    // First visit: the closest view that still tells a story
    if (before) now.go(before.level, before.level === 4 ? undefined : before.day);
    else if (kind === "map") now.go(items.length < 40 ? 2 : years ? 4 : 3); else now.go(items.length < 40 ? 1 : 2);
  }, [items, kind]);

  useEffect(() => {
    if (!asked || asked.n === answered.current) return;
    answered.current = asked.n;
    const now = scene.current;
    if (!now) return;
    now.go(Math.min(now.level, kind === "map" ? 2 : 1) as Level, asked.day);
  }, [asked, kind]);

  const go = (act: (s: Scene) => void) => { if (scene.current && items.length) act(scene.current); };
  const toToday = () => go((s) => s.go(kind === "map" ? (Math.min(s.level, 2) as Level) : s.level, dayNumber(today())));
  const select = (step: number) => {
    const view = surface.current!, now = scene.current!, at = view.selected ? items.indexOf(view.selected) + step : Math.max(0, view.indexOf(now.focus() + 1) - 1), item = items[Math.max(0, Math.min(items.length - 1, at))];
    if (!item) return;
    view.selected = item; now.reveal(item); view.wake(); setSaid(describe(item));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const later = kind === "map" ? 1 : -1, view = surface.current, chosen = view?.selected;
    const act = {
      ArrowRight: () => select(later), ArrowDown: () => select(later), ArrowLeft: () => select(-later), ArrowUp: () => select(-later),
      Enter: () => { if (chosen) openViewing(chosen); }, " ": () => { if (chosen) openViewing(chosen); },
      "+": () => go((s) => s.zoom(1)), "=": () => go((s) => s.zoom(1)), "-": () => go((s) => s.zoom(-1)), 0: () => go((s) => s.all()), t: toToday, T: toToday,
      PageUp: () => go((s) => s.step(kind === "map" ? -1 : 1)), PageDown: () => go((s) => s.step(kind === "map" ? 1 : -1)),
      Home: () => go((s) => s.go(s.level, items[0].d)), End: () => go((s) => s.go(s.level, items.at(-1)!.d)),
      ...(chosen && { Escape: () => { view!.selected = null; view!.wake(); setSaid(""); } }),
    }[e.key];
    if (act) { e.preventDefault(); act(); }
  };

  return (
    <>
      <div className="ct-stage">
        <canvas ref={canvas} tabIndex={0} role="application" onKeyDown={onKey} onBlur={() => { if (surface.current) { surface.current.selected = null; surface.current.wake(); } }}
          aria-label={`${kind === "map" ? "Cinema map" : "Timeline"} of everything you have watched. Arrow keys move between viewings, Enter opens one, plus and minus zoom.`} />
        {children}
        <div ref={tip} className="ct-tip" hidden={!hover} aria-hidden="true">
          {hover && <>
            <Poster src={hover.movie.poster} title={hover.movie.title} width={62} />
            <div><b>{hover.movie.title}</b><span>{whatOf(hover)}</span><span>{longDay(hover.d)}</span><span>{whenOf(hover)}</span>{(hover.rating !== null || hover.again) && <span>{[hover.rating !== null && `Rated ${hover.rating}/10`, hover.again && "Seen before"].filter(Boolean).join(" · ")}</span>}</div>
          </>}
        </div>
        <p className="ct-sr" role="status">{said}</p>
      </div>
      <footer className="ct-bar" inert={!items.length}>
        <div className="ct-where"><strong>{items.length ? bar.label : ""}</strong><span>{items.length ? bar.brief : ""}</span></div>
        <div className="ct-zoom">
          <button type="button" className="ct-btn is-round" aria-label="Zoom out" title="Zoom out" onClick={() => go((s) => s.zoom(-1))}><Icon name="minus" /></button>
          <Segmented label="Scale" value={bar.level} options={LEVELS} onChange={(level) => go((s) => (level === 4 ? s.all() : s.go(level)))} />
          <button type="button" className="ct-btn is-round" aria-label="Zoom in" title="Zoom in" onClick={() => go((s) => s.zoom(1))}><Icon name="plus" /></button>
        </div>
        <div className="ct-jump">
          <button type="button" className="ct-btn is-round is-step" aria-label="Earlier" title="Earlier" onClick={() => go((s) => s.step(-1))}><Icon name="left" /></button>
          <button type="button" className="ct-btn" onClick={toToday}>Today</button>
          <button type="button" className="ct-btn is-round is-step" aria-label="Later" title="Later" onClick={() => go((s) => s.step(1))}><Icon name="right" /></button>
          <label className="ct-btn is-round ct-date" title="Go to a date"><Icon name="cal" />
            <input type="date" aria-label="Go to a date" min={items[0] && dayOf(items[0].d)} max={today()} onChange={(e) => { const { value } = e.target; if (value.length === 10 && !value.startsWith("0")) go((s) => s.go(Math.min(s.level, 2) as Level, dayNumber(value))); }} />
          </label>
        </div>
      </footer>
    </>
  );
}
