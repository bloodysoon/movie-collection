import { useState } from "react";
import { createStore } from "~/lib/store";

export type LibraryFilter = "all" | "watchlist" | "watched" | "favorites" | "liked" | "disliked";
export type FriendsTab = "friends" | "requests" | "find";

export type Route =
  | { page: "home" }
  | { page: "timeline" }
  | { page: "dashboard" }
  | { page: "settings" }
  | { page: "library"; filter: LibraryFilter; search?: string; genre?: string }
  | { page: "friends"; tab?: FriendsTab }
  | { page: "activity" }
  | { page: "recommendations" }
  | { page: "profile"; nickname: string }
  /** `origin` names the poster the film was opened from, so it can fly back. */
  | { page: "movie"; id: number; origin?: string };

export interface Entry { key: number; route: Route }

let nextKey = 1;
const history = createStore<{ stack: Entry[]; index: number }>({
  stack: [{ key: 0, route: { page: "home" } }],
  index: 0,
});

/** What each visited screen should look like when you come back to it. */
const memory = new Map<number, Map<string, unknown>>();

export const recall = <T,>(key: number, name: string) => memory.get(key)?.get(name) as T | undefined;
export function remember(key: number, name: string, value: unknown) {
  if (!memory.has(key)) memory.set(key, new Map());
  memory.get(key)!.set(name, value);
}

/** useState that survives leaving a screen and going back to it. */
export function useScreenState<T>(key: number, name: string, initial: T) {
  const [value, setValue] = useState<T>(() => recall<T>(key, name) ?? initial);
  const update = (next: T) => { remember(key, name, next); setValue(next); };
  return [value, update] as const;
}

const same = (a: Route, b: Route) => JSON.stringify({ ...a, origin: 0 }) === JSON.stringify({ ...b, origin: 0 });

export function go(route: Route) {
  const { stack, index } = history.get();
  if (same(stack[index].route, route)) return;
  for (const dropped of stack.slice(index + 1)) memory.delete(dropped.key);
  history.set({ stack: [...stack.slice(0, index + 1), { key: nextKey++, route }], index: index + 1 });
}

export const back = () => history.set((h) => (h.index > 0 ? { ...h, index: h.index - 1 } : h));
export const forward = () => history.set((h) => (h.index < h.stack.length - 1 ? { ...h, index: h.index + 1 } : h));

export function resetNavigation() {
  memory.clear();
  history.set({ stack: [{ key: nextKey++, route: { page: "home" } }], index: 0 });
}

export function useNavigation() {
  const { stack, index } = history.use();
  const top = stack[index];
  let base = index;
  while (stack[base].route.page === "movie" && base > 0) base--;
  return {
    /** The screen underneath; films open on top of it. */
    screen: stack[base],
    movie: top.route.page === "movie" ? (top as Entry & { route: { page: "movie" } }) : null,
    canGoBack: index > 0,
    canGoForward: index < stack.length - 1,
  };
}
