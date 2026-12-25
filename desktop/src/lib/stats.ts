import type { Movie } from "@/types/movie";
import { addDays, dayNumber, weekday, type Day } from "~/lib/dates";
import { splitList } from "~/lib/util";
import type { Viewing } from "~/state/timeline";

export const minutesOf = (movie: Movie) => parseInt(movie.runtime ?? "", 10) || 0;
export const imdbOf = (movie: Movie) => Number(movie.imdb_rating) || null;
export const oscarsOf = (movie: Movie) => Number(movie.awards?.match(/Won (\d+) Oscar/)?.[1] ?? 0);
export const totalMinutes = (viewings: Viewing[]) => viewings.reduce((sum, v) => sum + minutesOf(v.movie), 0);

/** 5,000 minutes as "83h"; less than an hour stays in minutes. */
export const hours = (minutes: number) => (minutes < 60 ? `${minutes}m` : `${Math.round(minutes / 60).toLocaleString("en-US")}h`);

export interface Tally { name: string; count: number; movies: Movie[] }

/** Most frequent first. A film counts once for each name it carries. */
export function tally(movies: Movie[], names: (movie: Movie) => string[], limit: number): Tally[] {
  const found = new Map<string, Movie[]>();
  for (const movie of movies) {
    for (const name of new Set(names(movie))) {
      const list = found.get(name);
      if (list) list.push(movie); else found.set(name, [movie]);
    }
  }
  return [...found].map(([name, list]) => ({ name, count: list.length, movies: list }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit);
}

export const genresOf = (movie: Movie) => splitList(movie.genre);
export const directorsOf = (movie: Movie) => splitList(movie.director);
export const actorsOf = (movie: Movie) => splitList(movie.actors);
export const countriesOf = (movie: Movie) => splitList(movie.country);

export const countBy = <T,>(items: T[], key: (item: T) => string | number) => {
  const counts = new Map<string | number, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
};

/** The longest run of weeks in a row with at least one film. */
export function longestStreak(viewings: Viewing[]) {
  const weeks = [...new Set(viewings.map((v) => (dayNumber(v.day) - weekday(v.day)) / 7))].sort((a, b) => a - b);
  let best = 0, run = 0;
  weeks.forEach((week, i) => { run = week === weeks[i - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); });
  return best;
}

/** Every day from `from` to `to`, padded to whole weeks starting on Monday. */
export function calendar(from: Day, to: Day) {
  const days: Array<Day | null> = Array(weekday(from)).fill(null);
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

export const average = (numbers: number[]) => (numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null);
