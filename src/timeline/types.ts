import type { Movie } from "@/types/movie";
import type { Day } from "./dates";

export type EntryState = "watching" | "completed" | "on_hold" | "dropped";

/** One row of watch_log: one time a film or an episode was, or is being, watched. */
export interface Entry {
  id: number;
  movie_id: number;
  episode_id: number | null;
  state: EntryState;
  started_on: Day | null;
  started_at: string | null;
  finished_on: Day | null;
  finished_at: string | null;
  /** Empty means: work it out from the history. */
  rewatch: boolean | null;
  rating: number | null;
  note: string | null;
  updated_at?: string;
  /** Only on this device so far. */
  local?: boolean;
}

export interface Episode {
  id: number;
  movie_id: number;
  season: number;
  number: number;
  title: string | null;
  aired_on: Day | null;
  minutes: number | null;
  imdb_id: string | null;
}

export type Status = "planned" | "watching" | "completed" | "rewatching" | "on_hold" | "dropped";

export const STATUS_NAMES: Record<Status, string> = {
  planned: "Planned", watching: "Watching", completed: "Completed", rewatching: "Rewatching", on_hold: "On hold", dropped: "Dropped",
};

/** A finished viewing, ready to be shown. */
export interface Viewing {
  key: string;
  movie: Movie;
  episode?: Episode;
  /** The evening it belongs to. */
  day: Day;
  startedOn: Day | null;
  /** Minutes after midnight of `day`; empty if nobody wrote it down. */
  start: number | null;
  end: number | null;
  /** Official running time. */
  minutes: number;
  again: boolean;
  /** Which time this was: 1 for the first. */
  nth: number;
  rating: number | null;
  note: string | null;
  /** Missing when the day is a guess: when the film was marked as watched. */
  entryId?: number;
}

/** What takes one place on the map: a film, or all episodes of one season seen on one day. */
export interface Item {
  id: number;
  key: string;
  movie: Movie;
  viewings: Viewing[];
  /** Day number, and the same with the time of day as a fraction. */
  d: number;
  at: number;
  start: number | null;
  end: number | null;
  minutes: number;
  year: number;
  month: number;
  /** 0 for a film. */
  eps: number;
  season: number;
  numbers: number[];
  again: boolean;
  nth: number;
  rating: number | null;
  guess: boolean;
}

export interface Active {
  entry: Entry;
  movie: Movie;
  episode?: Episode;
  status: "watching" | "rewatching";
}
