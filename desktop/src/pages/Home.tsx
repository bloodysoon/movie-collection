import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { CheckCircle, FilmStrip, Heart, Plus, Shuffle, Star } from "@phosphor-icons/react";
import { useWatchLog } from "@/timeline";
import type { Movie } from "@/types/movie";
import { Empty } from "~/components/controls";
import { Poster } from "~/components/Poster";
import { PosterCard } from "~/components/PosterCard";
import { Shelf } from "~/components/Shelf";
import { reducedMotion } from "~/lib/motion";
import { cx, known, splitList } from "~/lib/util";
import { scoreOf, useLibrary } from "~/state/library";
import { go, useScreenState } from "~/state/nav";
import { useSocial } from "~/state/social";
import { ambient, openSpotlight } from "~/state/ui";


const SHELF_WIDTH = 158;
const DECK = 7;
const byNewest = (a: Movie, b: Movie) => b.created_at.localeCompare(a.created_at);
const byScore = (a: Movie, b: Movie) => (scoreOf(b) ?? 0) - (scoreOf(a) ?? 0);

export function Home({ entryKey, covered }: { entryKey: number; covered: boolean }) {
  const { movies, loading } = useLibrary();
  const { recommendations, userId } = useSocial();
  const { active: watching } = useWatchLog();

  const shelves = useMemo(() => {
    const watchlist = movies.filter((m) => m.status === "watchlist");
    return {
      recent: [...movies].sort(byNewest).slice(0, 20),
      best: watchlist.filter((m) => scoreOf(m) !== null).sort(byScore).slice(0, 20),
      favorites: movies.filter((m) => m.is_favorite).sort(byNewest).slice(0, 20),
      loved: movies.filter((m) => m.status === "watched" && m.rating != null).sort(byScore).slice(0, 20),
    };
  }, [movies]);
  const received = recommendations.filter((r) => r.to_user_id === userId).slice(0, 16);

  if (loading) return <HomeSkeleton />;
  if (movies.length === 0) {
    return (
      <Empty icon={<FilmStrip />} title="Start your collection" action={
        <button type="button" className="button button-primary" onClick={() => openSpotlight()}><Plus weight="bold" />Add Your First Movie</button>
      }>Search any film by title. Posters, cast and ratings fill in on their own.</Empty>
    );
  }

  return (
    <div className="home">
      <Hero movies={movies} entryKey={entryKey} covered={covered} />
      {watching.length > 0 && (
        <Shelf title="Watching Now" onSeeAll={() => go({ page: "timeline" })}>
          {watching.map(({ movie }) => <PosterCard key={movie.id} movie={movie} width={SHELF_WIDTH} place="watching" />)}
        </Shelf>
      )}
      <Shelf title="Recently Added" onSeeAll={() => go({ page: "library", filter: "all" })}>
        {shelves.recent.map((m) => <PosterCard key={m.id} movie={m} width={SHELF_WIDTH} place="recent" />)}
      </Shelf>
      {received.length > 0 && (
        <Shelf title="From Your Friends" onSeeAll={() => go({ page: "recommendations" })}>
          {received.map((r) => {
            const have = movies.find((m) => m.imdb_id && m.imdb_id === r.movie_imdb_id);
            return (
              <button key={r.id} type="button" className="friend-pick" onClick={() =>
                have ? go({ page: "movie", id: have.id })
                : r.movie_imdb_id ? openSpotlight(r.movie_imdb_id) : go({ page: "recommendations" })}>
                <Poster src={r.movie_poster} title={r.movie_title} width={84} />
                <span>
                  <b>{r.movie_title}</b>
                  <small>{r.from_nickname ?? "A friend"}</small>
                  {r.message && <q>{r.message}</q>}
                </span>
              </button>
            );
          })}
        </Shelf>
      )}
      {shelves.best.length > 2 && (
        <Shelf title="Top Rated on Your Watchlist" onSeeAll={() => go({ page: "library", filter: "watchlist" })}>
          {shelves.best.map((m) => <PosterCard key={m.id} movie={m} width={SHELF_WIDTH} place="best" />)}
        </Shelf>
      )}
      {shelves.favorites.length > 0 && (
        <Shelf title="Favorites" onSeeAll={() => go({ page: "library", filter: "favorites" })}>
          {shelves.favorites.map((m) => <PosterCard key={m.id} movie={m} width={SHELF_WIDTH} place="favorites" />)}
        </Shelf>
      )}
      {shelves.loved.length > 2 && (
        <Shelf title="You Rated These Highest" onSeeAll={() => go({ page: "library", filter: "watched" })}>
          {shelves.loved.map((m) => <PosterCard key={m.id} movie={m} width={SHELF_WIDTH} place="loved" />)}
        </Shelf>
      )}
    </div>
  );
}

/** A deck of posters. The one in front lights the whole window. */
function Hero({ movies, entryKey, covered }: { movies: Movie[]; entryKey: number; covered: boolean }) {
  const { update } = useLibrary();
  const { watched } = useWatchLog();
  const watchlist = useMemo(() => movies.filter((m) => m.status === "watchlist").sort(byNewest), [movies]);
  const fromWatchlist = watchlist.length > 0;

  // The deck is dealt once per visit; marking a film watched must not reshuffle it.
  const [ids, setIds] = useScreenState<number[]>(entryKey, "deck",
    (fromWatchlist ? watchlist : [...movies].sort(byNewest)).slice(0, DECK).map((m) => m.id));
  const [index, setIndex] = useScreenState(entryKey, "front", 0);
  const [paused, setPaused] = useState(false);
  const deck = ids.map((id) => movies.find((m) => m.id === id)).filter((m): m is Movie => Boolean(m));
  const at = deck.length ? index % deck.length : 0;
  const front = deck[at];
  const running = deck.length > 1 && !paused && !covered && !reducedMotion();

  useEffect(() => { if (!covered) ambient.set(front?.poster ?? null); }, [front?.poster, covered]);

  const shuffle = () => {
    const pool = fromWatchlist ? watchlist : movies;
    const next = [...pool].map((m) => ({ m, r: Math.random() - (m.id === front?.id ? 2 : 0) })).sort((a, b) => b.r - a.r).slice(0, DECK);
    setIds(next.map(({ m }) => m.id));
    setIndex(0);
  };

  if (!front) return null;
  const origin = `hero:${front.id}`;
  const open = () => go({ page: "movie", id: front.id, origin });

  return (
    <section className="hero" aria-roledescription="carousel" aria-label={fromWatchlist ? "From your Watchlist" : "From your collection"}
      onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <div className="hero-text" key={front.id}>
        <p className="hero-kicker">{fromWatchlist ? "On your Watchlist" : "In your collection"}</p>
        <h1 className={cx(front.title.length > 22 && "is-long")}>{front.title}</h1>
        <p className="meta">
          {front.year && <span>{front.year}</span>}
          {known(front.runtime) && <span>{front.runtime}</span>}
          {splitList(front.genre).slice(0, 2).map((g) => <span key={g}>{g}</span>)}
          {scoreOf(front) !== null && <span className="score"><Star weight="fill" />{scoreOf(front)!.toFixed(1)}</span>}
        </p>
        {known(front.plot) && <p className="hero-plot">{front.plot}</p>}
        <div className="hero-actions">
          <button type="button" className="button button-primary button-large" onClick={open}>View Details</button>
          {front.status === "watchlist"
            ? <button type="button" className="button button-glass button-large" onClick={() => void watched(front)}><CheckCircle weight="bold" />Mark as Watched</button>
            : <span className="button button-glass button-large is-static"><CheckCircle weight="fill" className="tone-watched" />Watched</span>}
          <button type="button" className={cx("round-button is-large", front.is_favorite && "is-favorite")} aria-label="Favorite" aria-pressed={front.is_favorite}
            onClick={() => void update(front.id, { is_favorite: !front.is_favorite })}><Heart weight={front.is_favorite ? "fill" : "bold"} /></button>
          {(fromWatchlist ? watchlist : movies).length > 2 && (
            <button type="button" className="round-button is-large" aria-label="Shuffle" title="Shuffle" onClick={shuffle}><Shuffle weight="bold" /></button>
          )}
        </div>
      </div>

      <div className="deck">
        {deck.map((movie, i) => {
          const offset = (i - at + deck.length) % deck.length;
          const depth = offset === deck.length - 1 && deck.length > 3 ? -1 : offset;
          return (
            <button
              key={movie.id}
              type="button"
              className="deck-card"
              data-poster={depth === 0 ? origin : undefined}
              data-depth={depth}
              style={{ "--depth": depth } as CSSProperties}
              tabIndex={depth === 0 ? 0 : -1}
              aria-hidden={depth !== 0}
              aria-label={movie.title}
              onClick={depth === 0 ? open : () => setIndex(i)}
            >
              <Poster src={movie.poster} title={movie.title} width={300} eager={depth < 3} />
            </button>
          );
        })}
      </div>

      {deck.length > 1 && (
        <div className="pips">
          {deck.map((movie, i) => (
            <button key={movie.id} type="button" aria-label={`Show ${movie.title}`} aria-current={i === at} onClick={() => setIndex(i)}>
              {i === at && <span key={`${at}-${running}`} className={cx(running && "is-running")} onAnimationEnd={() => setIndex((at + 1) % deck.length)} />}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function HomeSkeleton() {
  return (
    <div className="home" aria-busy="true" aria-label="Loading your collection">
      <section className="hero">
        <div className="hero-text"><div className="bone" style={{ width: 340, height: 52 }} /><div className="bone" style={{ width: 220, height: 16 }} /><div className="bone" style={{ width: 400, height: 64 }} /></div>
        <div className="deck"><div className="deck-card bone" data-depth={0} style={{ "--depth": 0 } as CSSProperties} /></div>
      </section>
      <div className="shelf"><div className="shelf-track">{Array.from({ length: 7 }, (_, i) => <div key={i} className="card"><div className="bone card-bone" /></div>)}</div></div>
    </div>
  );
}
