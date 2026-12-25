import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, BookmarkSimple, CheckCircle, DotsThree, Heart, PaperPlaneTilt, Star, ThumbsDown, ThumbsUp } from "@phosphor-icons/react";
import type { Movie } from "@/types/movie";
import { Rating, Segmented } from "~/components/controls";
import { Poster } from "~/components/Poster";
import { PosterCard } from "~/components/PosterCard";
import { Scroller } from "~/components/Scroller";
import { Shelf } from "~/components/Shelf";
import { reducedMotion, SPRING } from "~/lib/motion";
import { cx, imdbUrl, known, splitList } from "~/lib/util";
import { useLibrary } from "~/state/library";
import { back, go, recall, remember, useNavigation } from "~/state/nav";
import { ambient, movieMenu, recommend } from "~/state/ui";

interface Shown { key: number; id: number; origin?: string }

const sourceOf = (origin?: string) => {
  const element = origin ? document.querySelector<HTMLElement>(`[data-poster="${CSS.escape(origin)}"]`) : null;
  if (!element) return null;
  const box = element.getBoundingClientRect();
  const visible = box.bottom > 40 && box.top < innerHeight - 20 && box.right > 60 && box.left < innerWidth - 20;
  return visible ? { element, box } : null;
};

/** Keeps the closing film on screen until its poster has landed. */
export function MovieLayer({ onCover }: { onCover: (covered: boolean) => void }) {
  const { movie: entry } = useNavigation();
  const { movies } = useLibrary();
  const [shown, setShown] = useState<Shown | null>(null);
  const target = entry ? { key: entry.key, id: entry.route.id, origin: entry.route.origin } : null;

  if (target && shown?.key !== target.key) setShown(target);
  const closing = !target && shown !== null;
  const film = shown && movies.find((m) => m.id === shown.id);

  // Deleted while open, or opened from a stale link
  useEffect(() => { if (shown && !film) { setShown(null); onCover(false); } }, [shown, film, onCover]);

  if (!shown || !film) return null;
  return (
    <MovieScreen
      key={shown.key}
      entryKey={shown.key}
      movie={film}
      origin={shown.origin}
      closing={closing}
      onCover={onCover}
      onClosed={() => setShown(null)}
    />
  );
}

function MovieScreen({ entryKey, movie, origin, closing, onCover, onClosed }: {
  entryKey: number; movie: Movie; origin?: string; closing: boolean;
  onCover: (covered: boolean) => void; onClosed: () => void;
}) {
  const { movies, update } = useLibrary();
  const layer = useRef<HTMLDivElement>(null);
  const poster = useRef<HTMLDivElement>(null);
  const flight = useRef<Animation>(undefined);
  const callbacks = useRef({ onCover, onClosed });
  callbacks.current = { onCover, onClosed };

  /* Shared-element flight: poster grows out of the grid, and shrinks back. */
  useLayoutEffect(() => {
    const art = poster.current!;
    const root = layer.current!;
    const { onCover, onClosed } = callbacks.current;
    const calm = reducedMotion();
    let hidden: HTMLElement | null = null;
    let done = false;

    // Read where the poster is right now, so an interrupted flight turns around mid-air.
    const now = art.getBoundingClientRect();
    flight.current?.cancel();

    if (!closing) {
      root.scrollTop = recall<number>(entryKey, "scroll") ?? 0;
      const source = calm ? null : sourceOf(origin);
      const to = art.getBoundingClientRect();
      const settle = () => { if (!done) { done = true; onCover(true); if (hidden) hidden.style.visibility = ""; } };
      if (source) {
        hidden = source.element;
        hidden.style.visibility = "hidden";
        const { box } = source;
        flight.current = art.animate(
          { transform: [`translate(${box.left - to.left}px, ${box.top - to.top}px) scale(${box.width / to.width})`, "none"] },
          { duration: 560, easing: SPRING }
        );
        flight.current.onfinish = settle;
      } else {
        const timer = setTimeout(settle, 360);
        return () => { clearTimeout(timer); };
      }
      return () => { done = true; if (hidden) hidden.style.visibility = ""; };
    }

    onCover(false);
    const source = calm ? null : sourceOf(origin);
    const finish = () => { if (hidden) hidden.style.visibility = ""; onClosed(); };
    if (source) {
      hidden = source.element;
      hidden.style.visibility = "hidden";
      const rest = art.getBoundingClientRect();
      const { box } = source;
      const path = (r: DOMRect) => `translate(${r.left - rest.left}px, ${r.top - rest.top}px) scale(${r.width / rest.width})`;
      flight.current = art.animate({ transform: [path(now), path(box)] }, { duration: 460, easing: SPRING, fill: "forwards" });
      flight.current.onfinish = finish;
      return () => { if (hidden) hidden.style.visibility = ""; };
    }
    root.dataset.fade = "";
    const timer = setTimeout(finish, 240);
    return () => { clearTimeout(timer); delete root.dataset.fade; };
  }, [closing, origin, entryKey]);

  useEffect(() => { if (!closing) ambient.set(movie.poster ?? null); }, [closing, movie.poster]);

  const imdb = imdbUrl(movie.imdb_id);
  const genres = splitList(movie.genre);
  const watched = movie.status === "watched";
  const facts = [
    ["Director", splitList(movie.director)],
    ["Cast", splitList(movie.actors)],
  ] as const;
  const details = [["Language", known(movie.language)], ["Country", known(movie.country)], ["Awards", known(movie.awards)]] as const;

  const related = useMemo(() => {
    const own = new Set(splitList(movie.genre));
    const people = new Set([...splitList(movie.director), ...splitList(movie.actors)]);
    return movies
      .filter((m) => m.id !== movie.id)
      .map((m) => ({
        m,
        weight: splitList(m.genre).filter((g) => own.has(g)).length
          + [...splitList(m.director), ...splitList(m.actors)].filter((p) => people.has(p)).length * 3,
      }))
      .filter(({ weight }) => weight > 1)
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 12)
      .map(({ m }) => m);
  }, [movies, movie.id, movie.genre, movie.director, movie.actors]);

  return (
    <Scroller className="movie" viewport={layer} closing={closing} label={movie.title}
      onScroll={(e) => { if (!closing) remember(entryKey, "scroll", e.currentTarget.scrollTop); }}>
      <div className="movie-hero">
        <div className="movie-poster" ref={poster}>
          <Poster src={movie.poster} title={movie.title} width={500} previewWidth={168} eager />
        </div>
        <div className="movie-info">
          <h1 className={cx(movie.title.length > 26 && "is-long")}>{movie.title}</h1>
          <p className="meta">
            {movie.year && <span>{movie.year}</span>}
            {known(movie.runtime) && <span>{movie.runtime}</span>}
            {genres.map((genre) => (
              <button key={genre} type="button" className="link-quiet" onClick={() => go({ page: "library", filter: "all", genre })}>{genre}</button>
            ))}
          </p>

          <div className="movie-actions">
            <Segmented
              label="List"
              value={watched ? "watched" : "watchlist"}
              options={[
                { value: "watchlist", label: "Watchlist", icon: <BookmarkSimple weight={watched ? "regular" : "fill"} /> },
                { value: "watched", label: "Watched", icon: <CheckCircle weight={watched ? "fill" : "regular"} /> },
              ]}
              onChange={(status) => void update(movie.id, { status })}
            />
            <button type="button" className={cx("round-button is-large", movie.is_favorite && "is-favorite")} aria-pressed={movie.is_favorite}
              aria-label="Favorite" title="Favorite" onClick={() => void update(movie.id, { is_favorite: !movie.is_favorite })}>
              <Heart weight={movie.is_favorite ? "fill" : "bold"} />
            </button>
            <button type="button" className="round-button is-large" aria-label="Recommend to a friend" title="Recommend to a friend" onClick={() => recommend.set(movie)}>
              <PaperPlaneTilt weight="bold" />
            </button>
            <button type="button" className="round-button is-large" aria-label="More actions" aria-haspopup="menu"
              onClick={(e) => { const box = e.currentTarget.getBoundingClientRect(); movieMenu.set({ id: movie.id, anchor: { x: box.left, y: box.bottom + 8, align: "start" } }); }}>
              <DotsThree weight="bold" />
            </button>
          </div>

          {known(movie.plot) && <p className="movie-plot">{movie.plot}</p>}

          <div className="scores">
            {known(movie.imdb_rating) && (
              <div className="score-block">
                <span className="score-big"><Star weight="fill" />{movie.imdb_rating}</span>
                <span className="score-label">
                  {imdb ? <a href={imdb} target="_blank" rel="noreferrer">IMDb<ArrowUpRight weight="bold" /></a> : "IMDb"}
                </span>
              </div>
            )}
            {known(movie.metascore) && (
              <div className="score-block"><span className="score-big">{movie.metascore}</span><span className="score-label">Metascore</span></div>
            )}
            <div className="score-block">
              <Rating value={movie.rating != null ? Number(movie.rating) : null} onChange={(rating) => void update(movie.id, { rating: rating ?? undefined })} />
              <span className="score-label">Your rating</span>
            </div>
            <div className="score-block opinion" data-shown={watched || undefined} inert={!watched}>
              <span className="opinion-buttons">
                <button type="button" className={cx("round-button", movie.liked === true && "is-on")} aria-pressed={movie.liked === true} aria-label="Like"
                  onClick={() => void update(movie.id, { liked: movie.liked === true ? null : true })}><ThumbsUp weight={movie.liked === true ? "fill" : "bold"} /></button>
                <button type="button" className={cx("round-button", movie.liked === false && "is-on")} aria-pressed={movie.liked === false} aria-label="Dislike"
                  onClick={() => void update(movie.id, { liked: movie.liked === false ? null : false })}><ThumbsDown weight={movie.liked === false ? "fill" : "bold"} /></button>
              </span>
              <span className="score-label">Your take</span>
            </div>
          </div>
        </div>
      </div>

      <div className="movie-more">
        <Notes movie={movie} />
        <dl className="credits">
          {facts.map(([label, names]) => names.length > 0 && (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{names.map((name) => (
                <button key={name} type="button" className="chip" onClick={() => go({ page: "library", filter: "all", search: name })}>{name}</button>
              ))}</dd>
            </div>
          ))}
          {details.map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </div>

      {related.length > 0 && (
        <Shelf title="More Like This in Your Collection">
          {related.map((m) => <PosterCard key={m.id} movie={m} width={150} place={`related-${movie.id}`} />)}
        </Shelf>
      )}
      <button type="button" className="sr-only" onClick={back}>Close</button>
    </Scroller>
  );
}

/** Saves by itself shortly after you stop typing. */
function Notes({ movie }: { movie: Movie }) {
  const { update } = useLibrary();
  const [text, setText] = useState(movie.notes ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const saved = useRef(movie.notes ?? "");
  const current = useRef(text);
  current.current = text;

  const save = useRef(async () => {});
  save.current = async () => {
    const value = current.current.trim();
    if (value === saved.current) { setState((s) => (s === "saving" ? "saved" : s)); return; }
    const before = saved.current;
    saved.current = value;
    const ok = await update(movie.id, { notes: value || undefined });
    if (!ok) saved.current = before;
    setState(ok ? "saved" : "failed");
  };

  useEffect(() => {
    if (text.trim() === saved.current) return;
    setState("saving");
    const timer = setTimeout(() => void save.current(), 700);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => {
    const flush = () => void save.current();
    window.addEventListener("beforeunload", flush);
    return () => { window.removeEventListener("beforeunload", flush); flush(); };
  }, []);

  return (
    <section className="notes">
      <header>
        <h2>Notes</h2>
        <span role="status">{{ idle: "", saving: "Saving…", saved: "Saved", failed: "Not saved" }[state]}</span>
      </header>
      <textarea value={text} rows={5} aria-label="Notes" placeholder="What stayed with you?" onChange={(e) => setText(e.target.value)} />
    </section>
  );
}
