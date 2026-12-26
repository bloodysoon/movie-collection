import type { Movie } from "@/types/movie";
import type { Day } from "./dates";
import { createStore } from "./store";
import type { Episode, Item, Viewing } from "./types";
import type { ViewingForm } from "./log";

/* What is open on top of the page. Can be called from anywhere: the timeline, a film's page, a menu. */

export interface LogRequest {
  movie?: Movie;
  day?: Day;
  /** Preselected episodes of a series. */
  episodes?: Episode[];
  /** Change this one instead of adding another. */
  viewing?: Viewing;
  /** Or move all of these at once. */
  group?: Viewing[];
  moved?: { day: Day; start: string; end: string };
  /** What was typed before saving failed. */
  draft?: ViewingForm;
}
export const logSheet = createStore<{ open: boolean; n: number; request: LogRequest }>({ open: false, n: 0, request: {} });
export const openLog = (request: LogRequest = {}) => logSheet.set({ open: true, n: logSheet.get().n + 1, request });
export const closeLog = () => logSheet.set({ ...logSheet.get(), open: false });

export type Spotted = Pick<Item, "key" | "d" | "movie">;
export const viewingSheet = createStore<{ open: boolean; item: Spotted | null }>({ open: false, item: null });
export const openViewing = (item: Spotted) => viewingSheet.set({ open: true, item });
export const closeViewing = () => viewingSheet.set({ ...viewingSheet.get(), open: false });
/** As it is stored in the timeline, for opening one viewing without knowing its group. */
export const spotOf = (v: Viewing, d: number): Spotted => ({ key: v.episode ? `${v.movie.id}s${v.episode.season}d${d}` : v.key, d, movie: v.movie });

/** Ask whatever mode is on screen to show this day. */
export const jump = createStore<{ day: number; n: number } | null>(null);
export const jumpTo = (day: number) => jump.set({ day, n: (jump.get()?.n ?? 0) + 1 });
