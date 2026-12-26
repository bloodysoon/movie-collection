"use client";

import { createContext, use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getEpisodeMinutes, getSeason } from "@/lib/omdb";
import { supabase } from "@/lib/supabase";
import type { Movie, MovieFormData } from "@/types/movie";
import { addDays, dayNumber, nowClock, today, type Day } from "./dates";
import { EMPTY, readCache, writeCache } from "./cache";
import { buildViewings, guessFrom, inARow, runtimeOf } from "./history";
import type { Active, Entry, Episode, Status, Viewing } from "./types";

/** What the app or the website around it provides. */
export interface Library {
  userId: string;
  movies: Movie[];
  loading: boolean;
  /** Applies at once; resolves to false if the server refused. */
  updateMovie: (id: number, changes: Partial<Movie>) => Promise<boolean>;
  /** Puts a new title into the collection. Null if that failed, after telling why. */
  addMovie: (data: MovieFormData) => Promise<Movie | null>;
  notify: (text: string, tone?: "ok" | "error") => void;
  openMovie: (movie: Movie) => void;
  /** Search for something that is not in the collection yet. */
  addTitle: (query?: string) => void;
  /** Where to read how the database is updated, if there is such a place. */
  openSetup?: () => void;
  /** The database belongs to the app itself, so it always has a place for the log. */
  selfContained?: boolean;
}

export interface ViewingForm {
  /** Set when changing a viewing that is already in the log. */
  id?: number;
  movie: Movie;
  episodes?: Episode[];
  day: Day;
  start: string;
  end: string;
  rating: number | null;
  note: string;
  again: boolean;
  /** The day being changed was only a guess, so there is no earlier viewing to keep. */
  replacesGuess?: boolean;
}

interface WatchLog extends Pick<Library, "movies" | "openMovie" | "addTitle" | "openSetup"> {
  ready: boolean;
  /** Oldest first. */
  viewings: Viewing[];
  /** In progress, most recently started first. */
  active: Active[];
  statusOf: (movie: Movie) => Status;
  /** Number of seasons, or null for a film. */
  seasonsOf: (movieId: number) => number | null;
  episodesOf: (movieId: number) => Episode[];
  /** Episodes seen at least once, by id. */
  seenEpisodes: Set<number>;
  loadSeason: (movie: Pick<Movie, "id" | "imdb_id">, season: number) => Promise<Episode[] | null>;
  registerSeries: (movie: Movie, seasons: number) => Promise<boolean>;
  /** Takes something found on IMDb into the collection, or finds it there. */
  adopt: (found: MovieFormData) => Promise<Movie | null>;

  start: (movie: Movie, episode?: Episode) => Promise<void>;
  complete: (movie: Movie) => Promise<void>;
  /** One press: it was watched today. */
  watched: (movie: Movie, episodes?: Episode[]) => Promise<void>;
  pause: (movie: Movie, state: "on_hold" | "dropped") => Promise<void>;
  plan: (movie: Movie) => Promise<void>;
  save: (form: ViewingForm) => Promise<boolean>;
  /** Moves several viewings together, in the order given. Without times each keeps its own and only the day changes. */
  retime: (list: Viewing[], day: Day, times: { start: string; end: string } | null) => Promise<boolean>;
  forget: (entryIds: number[]) => Promise<boolean>;

  /** False while the server has no place for the log and it lives on this device. */
  synced: boolean;
  /** Someone has to update the database by hand before series and sync work. */
  needsUpdate: boolean;
  /** The last attempt to reach the server failed. */
  offline: boolean;
  refresh: () => Promise<void>;
}

type Draft = Omit<Entry, "id" | "local" | "updated_at">;

const PAGE = 1000;
const FIELDS = "id,movie_id,episode_id,state,started_on,started_at,finished_on,finished_at,rewatch,rating,note,updated_at";
const EPISODE_FIELDS = "id,movie_id,season,number,title,aired_on,minutes,imdb_id";
/** No table, or the one from version 1.1.0. */
const needsSetup = (error: { code?: string }) => ["PGRST205", "42P01", "42703", "PGRST204"].includes(error.code ?? "");
const blank = (movie: Movie, episode?: Episode): Draft => ({
  movie_id: movie.id, episode_id: episode?.id ?? null, state: "completed", started_on: null, started_at: null, finished_on: null, finished_at: null, rewatch: null, rating: null, note: null,
});
const draftOf = (e: Entry): Draft => ({
  movie_id: e.movie_id, episode_id: e.episode_id, state: e.state, started_on: e.started_on, started_at: e.started_at, finished_on: e.finished_on, finished_at: e.finished_at, rewatch: e.rewatch, rating: e.rating, note: e.note,
});
/** Found on IMDb and not in the collection until the viewing is saved. */
export const asNew = (data: MovieFormData): Movie => ({ ...data, id: 0, is_favorite: false, created_at: "", updated_at: "" });
export const isNew = (movie: Movie) => movie.id === 0;
const isOpen = (e: Entry) => e.state !== "completed";
const byNumber = (a: Episode, b: Episode) => a.season - b.season || a.number - b.number;
const aired = (e: Episode) => !e.aired_on || e.aired_on <= today();

const Context = createContext<WatchLog | null>(null);

/** Mount once. With no user id it stays empty; another user starts from nothing. */
export function WatchLogProvider({ library, children }: { library: Library; children: ReactNode }) {
  const { userId, movies, loading } = library;
  const [ready, setReady] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [series, setSeries] = useState<Map<number, number>>(new Map());
  const [marked, setMarked] = useState<Map<number, string>>(new Map());
  const [synced, setSynced] = useState(false);
  const [offline, setOffline] = useState(false);
  const [owner, setOwner] = useState(userId);
  if (owner !== userId) {
    setOwner(userId); setReady(false); setSynced(false); setOffline(false);
    setEntries([]); setEpisodes([]); setSeries(new Map()); setMarked(new Map());
  }

  // Always current, so quick changes in a row build on each other.
  const live = useRef({ library, entries, episodes, series, synced });
  useLayoutEffect(() => { live.current.library = library; });
  const writes = useRef(0);
  const loadedAt = useRef(0);
  const catalogLoaded = useRef("");
  const refreshing = useRef<{ userId: string; done: Promise<void> } | null>(null);
  /** Rows on their way to the server: temporary id to the real one. */
  const sending = useRef(new Map<number, Promise<number | null>>());

  const putEntries = useCallback((next: Entry[]) => { live.current.entries = next; setEntries(next); }, []);
  const change = useCallback((next: (list: Entry[]) => Entry[]) => { writes.current++; putEntries(next(live.current.entries)); }, [putEntries]);
  const putEpisodes = useCallback((next: Episode[]) => { live.current.episodes = next; setEpisodes(next); }, []);
  const putSeries = useCallback((next: Map<number, number>) => { live.current.series = next; setSeries(next); }, []);
  const putSynced = useCallback((value: boolean) => { live.current.synced = value; setSynced(value); }, []);

  /* ── This device ── */

  useEffect(() => {
    let gone = false;
    if (!userId) return;
    void readCache(userId).then((stored) => {
      if (gone) return;
      const value = { ...EMPTY, ...stored };
      putEntries(value.entries); putEpisodes(value.episodes); putSeries(new Map(value.series)); setMarked(new Map(value.marked)); putSynced(value.synced); setReady(true);
    });
    return () => { gone = true; };
  }, [userId, putEntries, putEpisodes, putSeries, putSynced]);

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      // Rows still on their way to the server are left out; they come back with the next load.
      void writeCache(userId, { synced, entries: entries.filter((e) => e.id > 0 || e.local), episodes, series: [...series], marked: [...marked] });
    }, 300);
    return () => clearTimeout(timer);
  }, [ready, entries, episodes, series, marked, synced, userId]);

  /* ── Server ── */

  /** One round; true means something changed meanwhile and it should be asked again. */
  const loadOnce = useCallback(async (): Promise<boolean> => {
    const before = writes.current, left = () => live.current.library.userId !== userId;
    const own = <T,>(table: string, fields: string, order = "id") => async () => {
      const rows: T[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase.from(table).select(fields).eq("user_id", userId).order(order).range(from, from + PAGE - 1);
        if (error) throw error;
        rows.push(...(data as T[]));
        if (data.length < PAGE) return rows;
      }
    };

    // When films were marked as watched, including on the website
    const activity = await supabase.from("friend_activity").select("movie_id,created_at")
      .eq("user_id", userId).eq("activity_type", "added_watched").order("created_at", { ascending: false }).range(0, PAGE - 1);
    if (left()) return false;
    if (!activity.error) {
      const latest = new Map<number, string>();
      for (const row of activity.data) if (!latest.has(row.movie_id)) latest.set(row.movie_id, row.created_at);
      setMarked(latest);
    }

    try {
      const probe = await supabase.from("watch_log").select("updated_at", { count: "exact" }).eq("user_id", userId).order("updated_at", { ascending: false }).limit(1);
      if (probe.error) throw probe.error;

      if (catalogLoaded.current !== userId) {
        const [shows, list] = await Promise.all([own<{ movie_id: number; seasons: number }>("series", "movie_id,seasons", "movie_id")(), own<Episode>("episodes", EPISODE_FIELDS)()]);
        if (left()) return false;
        const known = new Map(shows.map((s) => [s.movie_id, s.seasons]));
        // Added before the server could tell a series from a film
        const late = [...live.current.series].filter(([id]) => !known.has(id) && live.current.library.movies.some((m) => m.id === id));
        if (late.length) {
          const { error } = await supabase.from("series").upsert(late.map(([movie_id, seasons]) => ({ movie_id, seasons, user_id: userId })));
          if (error) throw error;
        }
        putSeries(new Map([...known, ...late]));
        putEpisodes(list);
        catalogLoaded.current = userId;
      }

      // Send what was logged before the server had a place for it.
      const mine = new Set(live.current.library.movies.map((m) => m.id));
      const waiting = live.current.entries.filter((e) => e.local && mine.has(e.movie_id));
      if (waiting.length) {
        const { data, error } = await supabase.from("watch_log").insert(waiting.map((e) => ({ user_id: userId, ...draftOf(e) }))).select(FIELDS);
        if (error) throw error;
        if (left()) return false;
        const sent = new Set(waiting.map((e) => e.id));
        putEntries([...live.current.entries.filter((e) => !sent.has(e.id)), ...(data as unknown as Entry[])]);
        putSynced(true);
        return true;
      }

      const have = live.current.entries.filter((e) => e.id > 0);
      const newest = have.reduce((max, e) => ((e.updated_at ?? "") > max ? e.updated_at! : max), "");
      const total = probe.count ?? -1, changedAt = (probe.data[0]?.updated_at as string | undefined) ?? "";
      let rows: Entry[] | null = null;
      if (total !== have.length || changedAt !== newest) {
        // Only what changed, if that explains the difference; otherwise something was deleted elsewhere.
        if (newest && have.length > PAGE) {
          const { data, error } = await supabase.from("watch_log").select(FIELDS).eq("user_id", userId).gte("updated_at", newest).order("id").range(0, PAGE - 1);
          if (error) throw error;
          const fresh = data as unknown as Entry[], ids = new Set(fresh.map((e) => e.id)), merged = [...have.filter((e) => !ids.has(e.id)), ...fresh];
          if (data.length < PAGE && merged.length === total) rows = merged;
        }
        rows ??= await own<Entry>("watch_log", FIELDS)();
      }
      if (left()) return false;
      putSynced(true);
      setOffline(false);
      // Something changed while this was in flight, so the answer is already old.
      if (writes.current !== before) return true;
      if (rows) putEntries([...rows, ...live.current.entries.filter((e) => e.local)]);
    } catch (error) {
      if (left()) return false;
      if (needsSetup(error as { code?: string })) { putSynced(false); setOffline(false); }
      else { console.error("Could not load the watch log:", error); setOffline(true); }
    }
    loadedAt.current = Date.now();
    return false;
  }, [userId, putEntries, putEpisodes, putSeries, putSynced]);

  const refresh = useCallback(() => {
    if (refreshing.current?.userId !== userId) {
      const done = (async () => { for (let i = 0; i < 6 && await loadOnce(); i++); })().finally(() => { if (refreshing.current?.done === done) refreshing.current = null; });
      refreshing.current = { userId, done };
    }
    return refreshing.current!.done;
  }, [loadOnce, userId]);

  useEffect(() => {
    if (loading || !ready || !userId) return;
    void refresh();
    const onFocus = () => { if (Date.now() - loadedAt.current > 60_000) void refresh(); };
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);
    return () => { window.removeEventListener("focus", onFocus); window.removeEventListener("online", onFocus); };
  }, [loading, ready, refresh, userId]);

  /* ── Changes: shown at once, undone if the server refuses ── */

  const fail = useCallback((error: unknown, movieId: number) => {
    console.error("Could not save the watch log:", error);
    const title = live.current.library.movies.find((m) => m.id === movieId)?.title ?? "that title";
    live.current.library.notify(`Couldn’t save your viewing of ${title}. Try again.`, "error");
    return false;
  }, []);

  const insert = useCallback(async (drafts: Draft[]) => {
    if (!drafts.length) return true;
    const first = Math.min(0, ...live.current.entries.map((e) => e.id)) - 1;
    const rows: Entry[] = drafts.map((d, i) => ({ ...d, id: first - i }));
    if (!live.current.synced) { change((list) => [...list, ...rows.map((e) => ({ ...e, local: true }))]); return true; }
    change((list) => [...list, ...rows]);
    const request = Promise.resolve(supabase.from("watch_log").insert(drafts.map((d) => ({ user_id: userId, ...d }))).select(FIELDS));
    rows.forEach((row, i) => sending.current.set(row.id, request.then(({ data }) => (data as unknown as Entry[] | null)?.[i]?.id ?? null, () => null)));
    const { data, error } = await request.catch((e: unknown) => ({ data: null, error: e }));
    const ids = new Set(rows.map((r) => r.id));
    if (!error && data) { change((list) => [...list.filter((e) => !ids.has(e.id)), ...(data as unknown as Entry[])]); return true; }
    change((list) => list.filter((e) => !ids.has(e.id)));
    return fail(error, drafts[0].movie_id);
  }, [change, fail, userId]);

  const patch = useCallback(async (id: number, changes: Partial<Draft>) => {
    const pending = sending.current.get(id);
    if (pending) { const real = await pending; if (real === null) return false; id = real; }
    const old = live.current.entries.find((e) => e.id === id);
    if (!old) return false;
    change((list) => list.map((e) => (e.id === id ? { ...e, ...changes } : e)));
    if (old.local) return true;
    const { data, error } = await supabase.from("watch_log").update(changes).eq("id", id).eq("user_id", userId).select(FIELDS).single();
    if (!error) { change((list) => list.map((e) => (e.id === id ? (data as unknown as Entry) : e))); return true; }
    change((list) => list.map((e) => (e.id === id ? old : e)));
    return fail(error, old.movie_id);
  }, [change, fail, userId]);

  const retime = useCallback<WatchLog["retime"]>(async (list, day, times) => {
    const ids = await Promise.all(list.map((v) => sending.current.get(v.entryId!) ?? v.entryId!));
    const old = ids.flatMap((id) => live.current.entries.find((e) => e.id === id) ?? []);
    if (!old.length || old.length < list.length) return fail("Some of the viewings are gone", list[0].movie.id);
    const move = dayNumber(day) - dayNumber(list[0].day), rows = times && inARow(day, times.start, times.end, list.map((v) => v.minutes));
    const next = new Map(old.map((e, i) => [e.id, { ...e, ...(rows ? rows[i] : { started_on: e.started_on && addDays(e.started_on, move), finished_on: addDays(e.finished_on!, move) }) }]));
    change((all) => all.map((e) => next.get(e.id) ?? e));
    const remote = [...next.values()].filter((e) => !e.local);
    if (!remote.length) return true;
    // In one request, so it is all of them or none
    const { data, error } = await supabase.from("watch_log").upsert(remote.map((e) => ({ id: e.id, user_id: userId, ...draftOf(e) }))).select(FIELDS);
    const result = new Map((error ? old : (data as unknown as Entry[])).map((e) => [e.id, e]));
    change((all) => all.map((e) => result.get(e.id) ?? e));
    return error ? fail(error, old[0].movie_id) : true;
  }, [change, fail, userId]);

  const forget = useCallback(async (ids: number[]) => {
    const real = (await Promise.all(ids.map((id) => sending.current.get(id) ?? id))).filter((id) => id !== null);
    const gone = live.current.entries.filter((e) => real.includes(e.id));
    if (!gone.length) return true;
    change((list) => list.filter((e) => !gone.includes(e)));
    const remote = gone.filter((e) => !e.local).map((e) => e.id);
    if (!remote.length) return true;
    const { error } = await supabase.from("watch_log").delete().in("id", remote).eq("user_id", userId);
    if (!error) return true;
    change((list) => [...list, ...gone]);
    return fail(error, gone[0].movie_id);
  }, [change, fail, userId]);

  /* ── Series ── */

  const episodesOf = useCallback((movieId: number) => episodes.filter((e) => e.movie_id === movieId).sort(byNumber), [episodes]);

  const loadSeason = useCallback(async (movie: Pick<Movie, "id" | "imdb_id">, season: number): Promise<Episode[] | null> => {
    if (!live.current.synced) return null;
    const have = () => live.current.episodes.filter((e) => e.movie_id === movie.id && e.season === season).sort(byNumber);
    // A season that is still running is asked for again.
    if (have().length && have().every((e) => e.aired_on && e.aired_on < addDays(today(), -14))) return have();
    if (!movie.imdb_id) return have();
    try {
      const found = await getSeason(movie.imdb_id, season);
      if (!found.length) return have();
      const { data, error } = await supabase.from("episodes")
        .upsert(found.map((e) => ({ user_id: userId, movie_id: movie.id, season, ...e })), { onConflict: "movie_id,season,number" }).select(EPISODE_FIELDS);
      if (error) throw error;
      const rows = data as Episode[], ids = new Set(rows.map((e) => e.id));
      putEpisodes([...live.current.episodes.filter((e) => !ids.has(e.id)), ...rows]);
      return have();
    } catch (error) {
      console.error("Could not load the season:", error);
      if (have().length) return have();
      live.current.library.notify(`Couldn’t load the episodes of season ${season}. Try again.`, "error");
      return null;
    }
  }, [putEpisodes, userId]);

  const registerSeries = useCallback(async (movie: Movie, seasons: number) => {
    const { error } = await supabase.from("series").upsert({ movie_id: movie.id, user_id: userId, seasons });
    if (error && !needsSetup(error)) {
      console.error("Could not save the series:", error);
      live.current.library.notify(`Couldn’t load the seasons of ${movie.title}. Remove it and add it again.`, "error");
      return false;
    }
    putSeries(new Map(live.current.series).set(movie.id, seasons));
    return true;
  }, [putSeries, userId]);

  const adopt = useCallback<WatchLog["adopt"]>(async ({ seasons, ...data }) => {
    const inCollection = (fits: (m: Movie) => boolean) => live.current.library.movies.find(fits);
    const have = data.imdb_id && inCollection((m) => m.imdb_id === data.imdb_id);
    if (have) return have;
    // Watched is set together with the viewing, so that the date is the one you gave
    const movie = await live.current.library.addMovie({ ...data, status: "watchlist" });
    if (!movie) return null;
    for (let i = 0; i < 60 && !inCollection((m) => m.id === movie.id); i++) await new Promise((done) => setTimeout(done, 16));
    if (seasons) await registerSeries(movie, seasons);
    live.current.library.notify(`${movie.title} is now in your collection`);
    return movie;
  }, [registerSeries]);

  /** The one after `last`, or the first. Null when there is none, or it has not aired. */
  const nextEpisode = useCallback(async (movie: Movie, last?: Episode): Promise<Episode | null> => {
    const seasons = live.current.series.get(movie.id) ?? 0;
    for (let season = last?.season ?? 1; season <= seasons; season++) {
      const list = await loadSeason(movie, season);
      if (!list) return null;
      const next = list.find((e) => (!last || e.season > last.season || e.number > last.number));
      if (next) return aired(next) ? next : null;
    }
    return null;
  }, [loadSeason]);

  const lastSeen = useCallback((movieId: number) => {
    const done = live.current.entries.filter((e) => e.movie_id === movieId && e.state === "completed" && e.episode_id !== null);
    const known = new Map(live.current.episodes.map((e) => [e.id, e]));
    const latest = done.reduce((max, e) => (e.finished_on! > max ? e.finished_on! : max), "");
    return done.filter((e) => e.finished_on === latest).flatMap((e) => known.get(e.episode_id!) ?? []).sort(byNumber).at(-1);
  }, []);

  /** Running times come one by one, so they are asked for only once an episode has been watched. */
  const learnMinutes = useCallback(async (list: Episode[]) => {
    for (const e of list) {
      if (e.minutes || !e.imdb_id) continue;
      try {
        const minutes = await getEpisodeMinutes(e.imdb_id);
        if (!minutes) continue;
        putEpisodes(live.current.episodes.map((x) => (x.id === e.id ? { ...x, minutes } : x)));
        await supabase.from("episodes").update({ minutes }).eq("id", e.id).eq("user_id", userId);
      } catch { return; } // the usual length of the series is used instead
    }
  }, [putEpisodes, userId]);

  /* ── What the buttons do ── */

  const openEntry = (movieId: number) => live.current.entries.find((e) => e.movie_id === movieId && isOpen(e));
  const setWatched = useCallback(async (movie: Movie) => {
    const now = live.current.library.movies.find((m) => m.id === movie.id);
    return !now || now.status === "watched" ? true : live.current.library.updateMovie(movie.id, { status: "watched" });
  }, []);

  /** Seeing it again: write down the first time too, or it would be forgotten. */
  const keepGuess = useCallback(async (movie: Movie, day: Day) => {
    const now = live.current.library.movies.find((m) => m.id === movie.id) ?? movie;
    if (now.status !== "watched" || live.current.series.has(movie.id) || live.current.entries.some((e) => e.movie_id === movie.id && e.state === "completed")) return true;
    const guess = guessFrom(marked)(now);
    return guess < day ? insert([{ ...blank(movie), finished_on: guess }]) : true;
  }, [insert, marked]);

  const start = useCallback<WatchLog["start"]>(async (movie, episode) => {
    const open = openEntry(movie.id), begin = { state: "watching" as const, started_on: today(), started_at: nowClock() };
    if (live.current.series.has(movie.id)) {
      const target = episode ?? live.current.episodes.find((e) => e.id === open?.episode_id) ?? (await nextEpisode(movie, lastSeen(movie.id))) ?? (await nextEpisode(movie));
      if (!target) return;
      if (open) await patch(open.id, { ...begin, episode_id: target.id }); else await insert([{ ...blank(movie, target), ...begin }]);
      void learnMinutes([target]); // to tell when it ends
      return;
    }
    if (open) { await patch(open.id, open.started_on && open.state !== "watching" ? { state: "watching" } : begin); return; }
    if (await keepGuess(movie, today())) await insert([{ ...blank(movie), ...begin }]);
  }, [insert, keepGuess, lastSeen, learnMinutes, nextEpisode, patch]);

  /** After an episode the next one is waiting; after the last the series is done. */
  const moveOn = useCallback(async (movie: Movie, last: Episode) => {
    const open = openEntry(movie.id), next = await nextEpisode(movie, last);
    if (next) { if (open) await patch(open.id, { state: "watching", episode_id: next.id, started_on: null, started_at: null }); else await insert([{ ...blank(movie, next), state: "watching" }]); return; }
    if (open) await forget([open.id]);
    const seasons = live.current.series.get(movie.id) ?? 0, final = live.current.episodes.filter((e) => e.movie_id === movie.id && e.season === seasons).sort(byNumber).at(-1);
    if (final?.id === last.id) await setWatched(movie);
  }, [forget, insert, nextEpisode, patch, setWatched]);

  const complete = useCallback<WatchLog["complete"]>(async (movie) => {
    const open = openEntry(movie.id);
    if (!open) return;
    const episode = open.episode_id === null ? undefined : live.current.episodes.find((e) => e.id === open.episode_id);
    if (!(await patch(open.id, { state: "completed", finished_on: today(), finished_at: nowClock() }))) return;
    if (episode) { void learnMinutes([episode]); await moveOn(movie, episode); } else await setWatched(movie);
  }, [learnMinutes, moveOn, patch, setWatched]);

  const watched = useCallback<WatchLog["watched"]>(async (movie, list) => {
    if (list?.length) {
      const open = openEntry(movie.id), sorted = [...list].sort(byNumber);
      if (!(await insert(sorted.map((e) => ({ ...blank(movie, e), finished_on: today() }))))) return;
      void learnMinutes(sorted);
      if (open && !list.some((e) => e.id === open.episode_id)) return;
      await moveOn(movie, sorted.at(-1)!);
      return;
    }
    if (live.current.series.has(movie.id)) { const open = openEntry(movie.id); if (open) await complete(movie); else await setWatched(movie); return; }
    if (openEntry(movie.id)) { await complete(movie); return; }
    if ((await keepGuess(movie, today())) && (await insert([{ ...blank(movie), finished_on: today() }]))) await setWatched(movie);
  }, [complete, insert, keepGuess, learnMinutes, moveOn, setWatched]);

  const pause = useCallback<WatchLog["pause"]>(async (movie, state) => {
    const open = openEntry(movie.id);
    if (open) await patch(open.id, { state }); else await insert([{ ...blank(movie), state }]);
  }, [insert, patch]);

  const plan = useCallback<WatchLog["plan"]>(async (movie) => {
    // Today's viewing was a slip; older ones really happened.
    await forget(live.current.entries.filter((e) => e.movie_id === movie.id && (isOpen(e) || e.finished_on === today())).map((e) => e.id));
    const now = live.current.library.movies.find((m) => m.id === movie.id);
    if (now && now.status !== "watchlist") await live.current.library.updateMovie(movie.id, { status: "watchlist" });
  }, [forget]);

  const save = useCallback<WatchLog["save"]>(async ({ id, movie: given, episodes: list, day, start: from, end: to, rating, note, again, replacesGuess }) => {
    const movie = isNew(given) ? await adopt(given) : given;
    if (!movie) return false;
    // Past midnight, if it ended before it began
    const finished = from && to && to < from ? addDays(day, 1) : day;
    const row = (episode?: Episode): Draft => ({
      ...blank(movie, episode), started_on: from ? day : null, started_at: from || null, finished_on: finished, finished_at: to || null,
      rating, note: note.trim() || null, rewatch: again || null,
    });
    let ok: boolean;
    if (id !== undefined) {
      const changes: Partial<Draft> = row(list?.[0]);
      delete changes.movie_id;
      if (!list?.length) delete changes.episode_id;
      const old = live.current.entries.find((e) => e.id === id);
      // A film that took several evenings keeps its first one.
      if (!from && old?.started_on && old.started_on < day) Object.assign(changes, { started_on: old.started_on, started_at: old.started_at });
      ok = await patch(id, changes);
    } else if (list?.length) {
      const sorted = [...list].sort(byNumber), when = inARow(day, from, to, sorted.map((e) => e.minutes ?? runtimeOf(movie)));
      ok = await insert(sorted.map((e, i) => ({ ...row(e), ...when[i] })));
      if (ok) { const open = openEntry(movie.id); if (open && sorted.some((e) => e.id === open.episode_id)) await moveOn(movie, sorted.at(-1)!); }
    } else {
      const open = openEntry(movie.id);
      if (!replacesGuess && !(await keepGuess(movie, day))) return false;
      ok = open && day === today() ? await patch(open.id, { ...row(), started_on: from ? day : open.started_on, started_at: from || open.started_at }) : await insert([row()]);
    }
    if (!ok) return false;
    if (list?.length) void learnMinutes(list); else await setWatched(movie);
    // The film itself shows the score from the latest viewing.
    if (rating !== null && !list?.length && !live.current.entries.some((e) => e.movie_id === movie.id && e.id !== id && e.finished_on && e.finished_on > finished)) await live.current.library.updateMovie(movie.id, { rating });
    return true;
  }, [adopt, insert, keepGuess, learnMinutes, moveOn, patch, setWatched]);

  /* ── Views ── */

  const known = useMemo(() => new Map(episodes.map((e) => [e.id, e])), [episodes]);
  const viewings = useMemo(() => (ready ? buildViewings(movies, entries, known, guessFrom(marked), (id) => series.has(id)) : []), [ready, movies, entries, known, marked, series]);
  const states = useMemo(() => {
    const byMovie = new Map(movies.map((m) => [m.id, m])), status = new Map<number, Status>(), seen = new Set<string>(), seenEpisodes = new Set<number>();
    for (const e of entries) if (e.state === "completed") { seen.add(`${e.movie_id}:${e.episode_id}`); if (e.episode_id !== null) seenEpisodes.add(e.episode_id); }
    const active: Active[] = [];
    for (const entry of entries) {
      const movie = byMovie.get(entry.movie_id);
      if (!movie || entry.state === "completed") continue;
      const before = seen.has(`${entry.movie_id}:${entry.episode_id}`) || (entry.episode_id === null && movie.status === "watched");
      const now: Status = entry.state === "watching" ? (before ? "rewatching" : "watching") : entry.state;
      status.set(movie.id, now);
      if (now === "watching" || now === "rewatching") active.push({ entry, movie, episode: entry.episode_id === null ? undefined : known.get(entry.episode_id), status: now });
    }
    active.sort((a, b) => `${b.entry.started_on ?? "0"}${b.entry.started_at ?? ""}`.localeCompare(`${a.entry.started_on ?? "0"}${a.entry.started_at ?? ""}`) || a.entry.id - b.entry.id);
    return { status, active, seenEpisodes };
  }, [movies, entries, known]);

  const { openMovie, addTitle, openSetup } = library, needsUpdate = !synced && !library.selfContained;
  const value = useMemo<WatchLog>(() => ({
    movies, openMovie, addTitle, openSetup, ready: ready && !loading, viewings, active: states.active, seenEpisodes: states.seenEpisodes,
    statusOf: (movie) => states.status.get(movie.id) ?? (movie.status === "watched" ? "completed" : "planned"),
    seasonsOf: (id) => series.get(id) ?? null, episodesOf, loadSeason, registerSeries, adopt, start, complete, watched, pause, plan, save, retime, forget, synced, needsUpdate, offline, refresh,
  }), [movies, openMovie, addTitle, openSetup, ready, loading, viewings, states, series, episodesOf, loadSeason, registerSeries, adopt, start, complete, watched, pause, plan, save, retime, forget, synced, needsUpdate, offline, refresh]);

  return <Context value={value}>{children}</Context>;
}

export function useWatchLog() {
  const log = use(Context);
  if (!log) throw new Error("useWatchLog needs a WatchLogProvider");
  return log;
}
