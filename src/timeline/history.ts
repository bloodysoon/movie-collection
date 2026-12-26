import type { Movie } from "@/types/movie";
import { addDays, clock, dayNumber, dayOf, fromNumber, minutesOfDay, span, today, toDay, type Day } from "./dates";
import { franchiseOf } from "./franchises";
import type { Entry, Episode, Item, Status, Viewing } from "./types";

export const known = (value?: string | null) => (value && value !== "N/A" ? value : null);
export const splitNames = (value?: string | null) => (value ?? "").split(",").map((v) => v.trim()).filter((v) => v && v !== "N/A");
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** "169 min", "45 min" or "2 h 10 min" */
export function runtimeOf(movie: Movie) {
  const text = movie.runtime ?? "";
  const h = Number(text.match(/(\d+)\s*h/)?.[1] ?? 0), m = Number(text.match(/(\d+)\s*(?:m|$)/)?.[1] ?? 0);
  return h * 60 + m;
}

/** When something started ends by its running time. Nothing once that is half a day ago: it was put aside. */
export function endingOf(entry: Pick<Entry, "started_on" | "started_at">, minutes: number, now: number) {
  const began = minutesOfDay(entry.started_at);
  if (!entry.started_on || began === null || !minutes) return null;
  const end = dayNumber(entry.started_on) * 1440 + began + minutes;
  return now - end > 720 ? null : { at: clock(end), over: now >= end };
}

/** Episodes one after another, each taking its share of the time between start and end. */
export function inARow(day: Day, start: string, end: string, lengths: number[]): Array<Pick<Entry, "started_on" | "started_at" | "finished_on" | "finished_at">> {
  const from = minutesOfDay(start), to = minutesOfDay(end);
  if (from === null || to === null) return lengths.map((_, i) => {
    const begins = from !== null && i === 0, ends = to !== null && i === lengths.length - 1;
    return { started_on: begins ? day : null, started_at: begins ? start : null, finished_on: day, finished_at: ends ? end : null };
  });
  const parts = lengths.every(Boolean) ? lengths : lengths.map(() => 1), total = parts.reduce((a, b) => a + b, 0), room = to < from ? to + 1440 - from : to - from;
  const on = (minute: number) => addDays(day, Math.floor(minute / 1440));
  let passed = 0;
  return parts.map((part) => {
    const a = from + Math.round((room * passed) / total), b = from + Math.round((room * (passed += part)) / total);
    return { started_on: on(a), started_at: clock(a), finished_on: on(b), finished_at: clock(b) };
  });
}

/** Order of finishing; what has no time comes after what has. */
const byTime = (a: Entry, b: Entry) =>
  a.finished_on!.localeCompare(b.finished_on!) || (a.finished_at ?? a.started_at ?? "99").localeCompare(b.finished_at ?? b.started_at ?? "99") || Math.abs(a.id) - Math.abs(b.id);

/** Every finished viewing, oldest first. */
export function buildViewings(movies: Movie[], entries: Entry[], episodes: Map<number, Episode>, guessDay: (movie: Movie) => Day, isSeries: (id: number) => boolean) {
  const byId = new Map(movies.map((m) => [m.id, m]));
  const times = new Map<string, number>();
  const seen = new Set<number>();
  const viewings: Viewing[] = [];
  /** By series and minute: the evening whose episode ended just then. */
  const ended = new Map<string, Day>();

  for (const e of entries.filter((x) => x.state === "completed" && x.finished_on && byId.has(x.movie_id)).sort(byTime)) {
    const movie = byId.get(e.movie_id)!;
    const episode = e.episode_id === null ? undefined : episodes.get(e.episode_id);
    if (e.episode_id !== null && !episode) continue; // still loading
    const key = episode ? `e${episode.id}` : `m${movie.id}`;
    const nth = (times.get(key) ?? 0) + 1;
    times.set(key, nth);
    seen.add(movie.id);

    // A film started in the evening belongs to that evening, even if it ended after midnight.
    let day = e.finished_on!, start: number | null = null, end = minutesOfDay(e.finished_at);
    const began = minutesOfDay(e.started_at);
    const gap = e.started_on ? dayNumber(e.finished_on!) - dayNumber(e.started_on) : 0;
    if (gap === 0) start = began;
    else if (gap === 1 && began !== null && end !== null && end + 1440 - began < 720) { day = e.started_on!; start = began; end += 1440; }
    if (start !== null && end !== null && end < start) end = null;
    if (episode) {
      // So does the next episode, if it began the moment the last one ended.
      const evening = start === null ? undefined : ended.get(`${movie.id}:${dayNumber(day) * 1440 + start}`);
      if (evening && evening < day) {
        const late = (dayNumber(day) - dayNumber(evening)) * 1440;
        day = evening; start! += late; if (end !== null) end += late;
      }
      if (end !== null) ended.set(`${movie.id}:${dayNumber(day) * 1440 + end}`, day);
    }

    viewings.push({
      key: `v${e.id}`, movie, episode, day, startedOn: e.started_on, start, end,
      minutes: episode?.minutes ?? runtimeOf(movie), again: e.rewatch ?? nth > 1, nth: nth === 1 && e.rewatch ? 2 : nth,
      rating: e.rating === null ? null : Number(e.rating), note: e.note, entryId: e.id,
    });
  }
  for (const movie of movies) {
    if (movie.status !== "watched" || seen.has(movie.id) || isSeries(movie.id)) continue;
    viewings.push({ key: `m${movie.id}`, movie, day: guessDay(movie), startedOn: null, start: null, end: null, minutes: runtimeOf(movie), again: false, nth: 1, rating: movie.rating != null ? Number(movie.rating) : null, note: null });
  }
  return viewings.sort((a, b) => a.day.localeCompare(b.day) || (a.start ?? a.end ?? 1500) - (b.start ?? b.end ?? 1500));
}

/** Episodes of one season seen on one day become one item. Oldest first. */
export function toItems(viewings: Viewing[]): Item[] {
  const items: Item[] = [], groups = new Map<string, Item>();
  for (const v of viewings) {
    const d = dayNumber(v.day);
    const key = v.episode ? `${v.movie.id}s${v.episode.season}d${d}` : v.key;
    const group = v.episode && groups.get(key);
    if (group) {
      group.viewings.push(v); group.eps++; group.minutes += v.minutes; group.numbers.push(v.episode!.number);
      continue;
    }
    const date = fromNumber(d);
    const item: Item = {
      id: 0, key, movie: v.movie, viewings: [v], d, at: 0, start: v.start, end: v.end, minutes: v.minutes, year: date.getUTCFullYear(), month: date.getUTCFullYear() * 12 + date.getUTCMonth(),
      eps: v.episode ? 1 : 0, season: v.episode?.season ?? 0, numbers: v.episode ? [v.episode.number] : [], again: v.again, nth: v.nth, rating: v.rating, guess: v.entryId === undefined,
    };
    if (v.episode) groups.set(key, item);
    items.push(item);
  }
  for (const item of items) {
    if (item.eps > 1) {
      // A run of episodes begins with its first and ends with its last; a time known only for one in the middle says nothing of the rest
      const all = item.viewings, by = [...all].sort((a, b) => a.episode!.number - b.episode!.number), timed = all.every((v) => v.start !== null && v.end !== null);
      item.start = timed ? Math.min(...all.map((v) => v.start!)) : by[0].start;
      item.end = timed ? Math.max(...all.map((v) => v.end!)) : by.at(-1)!.end;
      if (item.start !== null && item.end !== null && item.end < item.start) item.end = null;
    }
    const time = item.start ?? item.end;
    item.at = item.d + (time === null ? 0.5 : time / 1440);
    item.numbers.sort((a, b) => a - b);
    if (item.eps > 1) {
      item.again = item.viewings.every((v) => v.again);
      const rated = item.viewings.flatMap((v) => v.rating ?? []);
      item.rating = rated.length ? Math.round((rated.reduce((a, b) => a + b, 0) / rated.length) * 10) / 10 : null;
    }
  }
  items.sort((a, b) => a.d - b.d || (a.start ?? a.end ?? 1500) - (b.start ?? b.end ?? 1500));
  items.forEach((item, i) => { item.id = i; });
  return items;
}

/** 1, 2, 3, 7 as "1–3, 7" */
export function runs(numbers: number[]) {
  const parts: string[] = [];
  const all = [...new Set(numbers)];
  for (let i = 0; i < all.length; i++) {
    const from = all[i];
    while (all[i + 1] === all[i] + 1) i++;
    parts.push(from === all[i] ? String(from) : `${from}–${all[i]}`);
  }
  return parts.join(", ");
}

export const whatOf = (item: Item) =>
  item.eps ? `Season ${item.season} · ${item.numbers.length > 1 ? "Episodes" : "Episode"} ${runs(item.numbers)}` : [item.movie.year, item.minutes ? span(item.minutes) : null].filter(Boolean).join(" · ");
export const shortWhat = (item: Item) => (item.eps ? `S${item.season} E${runs(item.numbers)}` : [item.movie.year, item.minutes ? span(item.minutes) : null].filter(Boolean).join(" · "));
export function whenOf(item: Pick<Item, "start" | "end" | "guess">) {
  if (item.guess) return "Approximate date";
  if (item.start !== null && item.end !== null && item.end > item.start) return `${clock(item.start)} – ${clock(item.end)}`;
  if (item.start !== null) return `Started ${clock(item.start)}`;
  if (item.end !== null) return `Finished ${clock(item.end)}`;
  return "Time not recorded";
}
/** For a caption with little room: nothing, when the time is not known. */
export const shortWhen = (item: Item) => (item.start !== null ? clock(item.start) : item.end !== null ? `until ${clock(item.end)}` : item.guess ? "Date approx." : "");

/* ── Counting ── */

export interface Tally { films: number; viewings: number; episodes: number; minutes: number }
export function tallyOf(items: Item[]): Tally {
  const films = new Set<number>();
  let viewings = 0, episodes = 0, minutes = 0;
  for (const i of items) { minutes += i.minutes; if (i.eps) episodes += i.eps; else { viewings++; films.add(i.movie.id); } }
  return { films: films.size, viewings, episodes, minutes };
}
export const brief = (t: Pick<Tally, "viewings" | "episodes">) =>
  [t.viewings && count(t.viewings, "film"), t.episodes && count(t.episodes, "episode")].filter(Boolean).join(" · ") || "Nothing watched";

/* ── Filters ── */

export interface Filters {
  q: string; type: "" | "film" | "series"; genre: string; franchise: string; status: "" | Status; again: "" | "first" | "again";
  from: Day | ""; to: Day | ""; yearFrom: string; yearTo: string; rating: string;
}
export const NO_FILTERS: Filters = { q: "", type: "", genre: "", franchise: "", status: "", again: "", from: "", to: "", yearFrom: "", yearTo: "", rating: "" };
export const activeFilters = (f: Filters) => Object.entries(f).filter(([key, value]) => key !== "q" && value).length;

export function filterViewings(viewings: Viewing[], f: Filters, statusOf: (movie: Movie) => Status) {
  const q = f.q.trim().toLowerCase();
  if (!q && !activeFilters(f)) return viewings;
  // Most of it is about the title, so each title is judged once.
  const verdict = new Map<number, boolean>();
  const fits = (m: Movie) => {
    let ok = verdict.get(m.id);
    if (ok === undefined) {
      ok = (!q || m.title.toLowerCase().includes(q)) && (!f.genre || splitNames(m.genre).includes(f.genre)) && (!f.franchise || franchiseOf(m.imdb_id)?.name === f.franchise)
        && (!f.status || statusOf(m) === f.status) && (!f.yearFrom || (m.year ?? 0) >= Number(f.yearFrom)) && (!f.yearTo || (m.year ?? 9999) <= Number(f.yearTo));
      verdict.set(m.id, ok);
    }
    return ok;
  };
  return viewings.filter((v) =>
    fits(v.movie) && (!f.type || (f.type === "series") === !!v.episode) && (!f.again || (f.again === "again") === v.again)
    && (!f.from || v.day >= f.from) && (!f.to || v.day <= f.to) && (!f.rating || (v.rating ?? (v.movie.rating != null ? Number(v.movie.rating) : 0)) >= Number(f.rating)));
}

/* ── Statistics ── */

const top = <T,>(map: Map<T, number>, limit: number) => [...map].sort((a, b) => b[1] - a[1]).slice(0, limit);
const add = <T,>(map: Map<T, number>, key: T, n = 1) => map.set(key, (map.get(key) ?? 0) + n);

export function statistics(items: Item[], movies: Movie[]) {
  const genres = new Map<string, Set<number>>(), days = new Map<number, number>(), months = new Map<number, number>(), years = new Map<number, number>(), weekdays = Array<number>(7).fill(0);
  const seen = new Map<number, { movie: Movie; times: number }>(), franchises = new Map<string, Set<number>>();
  let again = 0;
  for (const i of items) {
    const n = i.eps || 1;
    add(days, i.d, n); add(months, i.month, n); add(years, i.year, n);
    weekdays[(((i.d + 3) % 7) + 7) % 7] += n;
    again += i.viewings.filter((v) => v.again).length;
    if (!i.eps) { const s = seen.get(i.movie.id); if (s) s.times++; else seen.set(i.movie.id, { movie: i.movie, times: 1 }); }
    for (const g of splitNames(i.movie.genre)) { if (!genres.has(g)) genres.set(g, new Set()); genres.get(g)!.add(i.movie.id); }
    const f = franchiseOf(i.movie.imdb_id);
    if (f) { if (!franchises.has(f.name)) franchises.set(f.name, new Set()); franchises.get(f.name)!.add(i.movie.id); }
  }
  let streak = 0, streakEnd = 0, run = 0, last = NaN;
  for (const d of [...days.keys()].sort((a, b) => a - b)) { run = d === last + 1 ? run + 1 : 1; last = d; if (run > streak) { streak = run; streakEnd = d; } }

  // One score per title: the latest you gave it.
  const scores = new Map<number, number>();
  for (const i of items) { const r = i.rating ?? (i.movie.rating != null ? Number(i.movie.rating) : null); if (r !== null) scores.set(i.movie.id, r); }
  const rated = [...scores.values()];
  return {
    ...tallyOf(items), again, months, years, weekdays, days,
    average: rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : null, rated: rated.length,
    genres: [...genres].map(([name, set]) => ({ name, value: set.size })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name)).slice(0, 8),
    franchises: [...franchises].map(([name, set]) => ({ name, value: set.size })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name)),
    most: [...seen.values()].filter((s) => s.times > 1).sort((a, b) => b.times - a.times || a.movie.title.localeCompare(b.movie.title)).slice(0, 8),
    bestMonth: top(months, 1)[0] ?? null, bestDay: top(days, 1)[0] ?? null,
    streak, streakFrom: streak ? dayOf(streakEnd - streak + 1) : null, streakTo: streak ? dayOf(streakEnd) : null,
    waiting: movies.filter((m) => m.status === "watchlist").length,
  };
}

export const guessFrom = (marked: Map<number, string>) => (movie: Movie) => { const day = toDay(new Date(marked.get(movie.id) ?? movie.created_at)); return day > today() ? today() : day; };
