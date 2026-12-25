import { useDeferredValue, useEffect, useMemo, useRef, type CSSProperties } from "react";
import {
  BookmarkSimple, CheckCircle, FilmStrip, Heart, MagnifyingGlass, Plus, SortAscending, SortDescending, ThumbsDown, ThumbsUp, X,
} from "@phosphor-icons/react";
import type { Movie } from "@/types/movie";
import { Empty, Pick } from "~/components/controls";
import { PosterCard } from "~/components/PosterCard";
import { useFlip } from "~/lib/motion";
import { plural, splitList } from "~/lib/util";
import { scoreOf, useLibrary } from "~/state/library";
import { useScreenState, type LibraryFilter } from "~/state/nav";
import { ambient, openSpotlight, posterSize, setPosterSize } from "~/state/ui";

type Sort = "created_at" | "title" | "year" | "rating" | "metascore";
type Order = "asc" | "desc";

const SORTS: Array<{ value: Sort; label: string; first: Order }> = [
  { value: "created_at", label: "Date Added", first: "desc" },
  { value: "title", label: "Title", first: "asc" },
  { value: "year", label: "Year", first: "desc" },
  { value: "rating", label: "Rating", first: "desc" },
  { value: "metascore", label: "Metascore", first: "desc" },
];

const FILTERS: Record<LibraryFilter, { title: string; test: (movie: Movie) => boolean; icon: React.ReactNode; empty: string; hint: string }> = {
  all: { title: "All Movies", test: () => true, icon: <FilmStrip />, empty: "Start your collection", hint: "Search any film by title to add it." },
  watchlist: { title: "Watchlist", test: (m) => m.status === "watchlist", icon: <BookmarkSimple />, empty: "Nothing to watch yet", hint: "Films you want to see will wait for you here." },
  watched: { title: "Watched", test: (m) => m.status === "watched", icon: <CheckCircle />, empty: "Nothing watched yet", hint: "Mark a film as watched and it moves here." },
  favorites: { title: "Favorites", test: (m) => m.is_favorite === true, icon: <Heart />, empty: "No favorites yet", hint: "Click the heart on any poster to keep it here." },
  liked: { title: "Liked", test: (m) => m.liked === true, icon: <ThumbsUp />, empty: "No liked films yet", hint: "Give a watched film a thumbs up to see it here." },
  disliked: { title: "Disliked", test: (m) => m.liked === false, icon: <ThumbsDown />, empty: "No disliked films", hint: "Give a watched film a thumbs down to see it here." },
};

const compare: Record<Sort, (a: Movie, b: Movie) => number> = {
  created_at: (a, b) => a.created_at.localeCompare(b.created_at),
  title: (a, b) => a.title.localeCompare(b.title),
  year: (a, b) => (a.year ?? 0) - (b.year ?? 0),
  rating: (a, b) => (scoreOf(a) ?? 0) - (scoreOf(b) ?? 0),
  metascore: (a, b) => (Number(a.metascore) || 0) - (Number(b.metascore) || 0),
};

export function Library({ entryKey, filter, search: initialSearch, genre: initialGenre }: {
  entryKey: number; filter: LibraryFilter; search?: string; genre?: string;
}) {
  const { movies, loading, failed, refresh } = useLibrary();
  const size = posterSize.use();
  const [search, setSearch] = useScreenState(entryKey, "search", initialSearch ?? "");
  const [genre, setGenre] = useScreenState(entryKey, "genre", initialGenre ?? "");
  const [year, setYear] = useScreenState(entryKey, "year", "");
  const [sort, setSort] = useScreenState<Sort>(entryKey, "sort", "created_at");
  const [order, setOrder] = useScreenState<Order>(entryKey, "order", "desc");
  const field = useRef<HTMLInputElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const { title, test, icon, empty, hint } = FILTERS[filter];

  const inList = useMemo(() => movies.filter(test), [movies, test]);
  const { genres, years } = useMemo(() => ({
    genres: [...new Set(inList.flatMap((m) => splitList(m.genre)))].sort((a, b) => a.localeCompare(b)),
    years: [...new Set(inList.map((m) => m.year).filter((y): y is number => y != null))].sort((a, b) => b - a),
  }), [inList]);

  const needle = useDeferredValue(search.trim().toLowerCase());
  const shown = useMemo(() => {
    const found = inList.filter((m) =>
      (!needle || [m.title, m.actors, m.director, m.genre].some((text) => text?.toLowerCase().includes(needle))) &&
      (!genre || splitList(m.genre).includes(genre)) &&
      (!year || String(m.year) === year));
    const direction = order === "asc" ? 1 : -1;
    return found.sort((a, b) => direction * compare[sort](a, b) || b.id - a.id);
  }, [inList, needle, genre, year, sort, order]);

  useFlip(grid, shown.map((m) => m.id).join());
  useEffect(() => { ambient.set(shown[0]?.poster ?? null); /* light the room once on arrival */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key.toLowerCase() === "f") { event.preventDefault(); field.current?.focus(); field.current?.select(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const filtered = Boolean(needle || genre || year);
  const reset = () => { setSearch(""); setGenre(""); setYear(""); };

  return (
    <div className="page library">
      <header className="page-header">
        <h1>{title}</h1>
        {!loading && inList.length > 0 && <p>{filtered ? `${shown.length} of ${plural(inList.length, "movie")}` : plural(inList.length, "movie")}</p>}
      </header>

      {inList.length > 0 && (
        <div className="toolbar">
          <div className="search-field">
            <MagnifyingGlass weight="bold" />
            <input ref={field} value={search} placeholder="Title, person or genre" aria-label={`Search ${title}`} onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape" && search) { e.stopPropagation(); setSearch(""); } }} />
            {search && <button type="button" aria-label="Clear search" onClick={() => { setSearch(""); field.current?.focus(); }}><X weight="bold" /></button>}
          </div>
          <Pick label="Genre" value={genre} active={Boolean(genre)} onChange={setGenre}
            options={[{ value: "", label: "All Genres" }, ...genres.map((g) => ({ value: g, label: g }))]} />
          <Pick label="Year" value={year} active={Boolean(year)} onChange={setYear}
            options={[{ value: "", label: "All Years" }, ...years.map((y) => ({ value: String(y), label: String(y) }))]} />
          <div className="toolbar-end">
            <Pick label="Sort by" value={sort} options={SORTS}
              onChange={(next) => { setSort(next); setOrder(SORTS.find((s) => s.value === next)!.first); }} />
            <button type="button" className="round-button" aria-label={order === "asc" ? "Ascending. Switch to descending" : "Descending. Switch to ascending"}
              title={order === "asc" ? "Ascending" : "Descending"} onClick={() => setOrder(order === "asc" ? "desc" : "asc")}>
              {order === "asc" ? <SortAscending weight="bold" /> : <SortDescending weight="bold" />}
            </button>
            <input className="slider" type="range" min={116} max={260} step={4} value={size} aria-label="Poster size" title="Poster size"
              style={{ "--level": `${((size - 116) / 144) * 100}%` } as CSSProperties} onChange={(e) => setPosterSize(Number(e.target.value))} />
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid" style={{ "--card": `${size}px` } as CSSProperties} aria-busy="true">
          {Array.from({ length: 14 }, (_, i) => <div key={i} className="card"><div className="bone card-bone" /></div>)}
        </div>
      ) : failed ? (
        <Empty icon={<FilmStrip />} title="Couldn’t load your collection" action={<button type="button" className="button button-primary" onClick={() => void refresh()}>Try Again</button>}>
          Check your internet connection.
        </Empty>
      ) : inList.length === 0 ? (
        <Empty icon={icon} title={empty} action={(filter === "all" || filter === "watchlist") && (
          <button type="button" className="button button-primary" onClick={() => openSpotlight()}><Plus weight="bold" />Add a Movie</button>
        )}>{hint}</Empty>
      ) : shown.length === 0 ? (
        <Empty icon={<MagnifyingGlass />} title="No matches" action={<button type="button" className="button button-quiet" onClick={reset}>Clear Filters</button>}>
          Nothing in {title} fits that search.
        </Empty>
      ) : (
        <div className="grid" ref={grid} style={{ "--card": `${size}px` } as CSSProperties}>
          {shown.map((movie) => <PosterCard key={movie.id} movie={movie} width={size + 30} place="grid" lightsRoom />)}
        </div>
      )}
    </div>
  );
}
