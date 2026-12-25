import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";
import type { Movie, MovieFormData } from "@/types/movie";
import { toast } from "~/state/ui";

const PAGE = 1000; // Supabase returns at most this many rows per request
const cacheKey = (userId: string) => `mc:movies:${userId}`;

function readCache(userId: string): Movie[] | null {
  try {
    return JSON.parse(localStorage.getItem(cacheKey(userId)) ?? "null");
  } catch {
    return null;
  }
}

export const clearLibraryCache = (userId: string) => localStorage.removeItem(cacheKey(userId));

interface Library {
  movies: Movie[];
  loading: boolean;
  failed: boolean;
  refresh: () => Promise<void>;
  /** Applies at once and rolls back if the server refuses. */
  update: (id: number, changes: Partial<Movie>) => Promise<boolean>;
  remove: (movie: Movie) => Promise<boolean>;
  add: (data: MovieFormData) => Promise<{ movie?: Movie; error?: string }>;
}

const LibraryContext = createContext<Library | null>(null);

const clean = (value?: string) => value?.trim() || null;

/** Form values as database columns. */
const toRow = (data: MovieFormData) => ({
  title: data.title.trim(),
  year: data.year ?? null,
  genre: clean(data.genre),
  rating: data.rating ?? null,
  status: data.status,
  is_favorite: data.is_favorite ?? false,
  notes: clean(data.notes),
  actors: clean(data.actors),
  director: clean(data.director),
  plot: clean(data.plot),
  poster: clean(data.poster),
  imdb_id: clean(data.imdb_id),
  runtime: clean(data.runtime),
  language: clean(data.language),
  country: clean(data.country),
  awards: clean(data.awards),
  metascore: clean(data.metascore),
  imdb_rating: clean(data.imdb_rating),
});

/** Mounted once per signed-in user (keyed by id), so state never leaks between accounts. */
export function LibraryProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [cached] = useState(() => readCache(userId));
  const [movies, setMovies] = useState<Movie[]>(cached ?? []);
  const [loading, setLoading] = useState(!cached);
  const [failed, setFailed] = useState(false);
  const loadedAt = useRef(0);
  const writes = useRef(0);

  const refresh = useCallback(async () => {
    const writesBefore = writes.current;
    const rows: Movie[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from("movies").select("*").eq("user_id", userId).order("id").range(from, from + PAGE - 1);
      if (error) {
        console.error("Could not load movies:", error);
        setFailed(true);
        setLoading(false);
        return;
      }
      rows.push(...(data as Movie[]));
      if (data.length < PAGE) break;
    }
    loadedAt.current = Date.now();
    setFailed(false);
    setLoading(false);
    // A change made while this was in flight is newer than the response.
    if (writes.current === writesBefore) setMovies(rows);
  }, [userId]);

  useEffect(() => {
    void refresh();
    const onFocus = () => { if (Date.now() - loadedAt.current > 60_000) void refresh(); };
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
    };
  }, [refresh]);

  useEffect(() => {
    if (loading) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(cacheKey(userId), JSON.stringify(movies));
      } catch {
        clearLibraryCache(userId); // over quota: just start without a cache next time
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [movies, loading, userId]);

  const latest = useRef(movies);
  latest.current = movies;

  const update = useCallback(async (id: number, changes: Partial<Movie>) => {
    const previous = latest.current.find((movie) => movie.id === id);
    if (!previous) return false;
    const patch = { ...changes };
    // An opinion only makes sense for something you have seen.
    if (patch.status === "watchlist") patch.liked = null;
    writes.current++;
    setMovies((list) => list.map((movie) => (movie.id === id ? { ...movie, ...patch } : movie)));

    const row = Object.fromEntries(Object.entries(patch).map(([key, value]) => [key, value ?? null]));
    const { error } = await supabase.from("movies").update(row).eq("id", id).eq("user_id", userId);
    if (!error) return true;

    console.error("Could not update movie:", error);
    const undo = Object.fromEntries(Object.keys(patch).map((key) => [key, previous[key as keyof Movie]]));
    setMovies((list) => list.map((movie) => (movie.id === id ? { ...movie, ...undo } : movie)));
    toast(`Couldn’t save changes to ${previous.title}. Try again.`, "error");
    return false;
  }, [userId]);

  const remove = useCallback(async (movie: Movie) => {
    writes.current++;
    const { error } = await supabase.from("movies").delete().eq("id", movie.id).eq("user_id", userId);
    if (error) {
      console.error("Could not delete movie:", error);
      toast(`Couldn’t delete ${movie.title}. Try again.`, "error");
      return false;
    }
    setMovies((list) => list.filter((item) => item.id !== movie.id));
    toast(`${movie.title} deleted`);
    return true;
  }, [userId]);

  const add = useCallback(async (data: MovieFormData) => {
    writes.current++;
    const { data: row, error } = await supabase
      .from("movies").insert({ user_id: userId, ...toRow(data) }).select("*").single();
    if (error) {
      console.error("Could not add movie:", error);
      return {
        error: error.code === "23505"
          ? "This movie is already in a collection, so it can’t be added again."
          : "Couldn’t add this movie. Check your connection and try again.",
      };
    }
    setMovies((list) => [...list, row as Movie]);
    toast(`${data.title.trim()} added to ${data.status === "watched" ? "Watched" : "Watchlist"}`);
    return { movie: row as Movie };
  }, [userId]);

  const value = useMemo(
    () => ({ movies, loading, failed: failed && movies.length === 0, refresh, update, remove, add }),
    [movies, loading, failed, refresh, update, remove, add]
  );
  return <LibraryContext value={value}>{children}</LibraryContext>;
}

export function useLibrary() {
  const library = use(LibraryContext);
  if (!library) throw new Error("useLibrary needs a LibraryProvider");
  return library;
}

/** Your own score if there is one, otherwise IMDb's. */
export function scoreOf(movie: Movie) {
  if (movie.rating != null) return Number(movie.rating);
  const imdb = Number(movie.imdb_rating);
  return Number.isFinite(imdb) && imdb > 0 ? imdb : null;
}
