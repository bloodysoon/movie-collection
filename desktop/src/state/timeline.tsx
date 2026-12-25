import { useMemo, type ReactNode } from "react";
import { useWatchLog, WatchLogProvider, type Library } from "@/timeline";
import { useLibrary } from "~/state/library";
import { go } from "~/state/nav";
import { openSpotlight, toast } from "~/state/ui";

const openMovie: Library["openMovie"] = (movie) => go({ page: "movie", id: movie.id });
const openSetup = () => go({ page: "settings" });
const addTitle = (query?: string) => openSpotlight(undefined, query);

/** The watch log is shared with the website; this connects it to the app around it. */
export function TimelineProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const { movies, loading, update, add } = useLibrary();
  const library = useMemo<Library>(() => ({ userId, movies, loading, updateMovie: update, notify: toast, openMovie, addTitle, openSetup,
    addMovie: async (data) => {
      const { movie, error } = await add(data, null);
      if (error) toast(error, "error");
      return movie ?? null;
    },
  }), [userId, movies, loading, update, add]);
  return <WatchLogProvider library={library}>{children}</WatchLogProvider>;
}

/** Films only, newest first. */
export function useFilmLog() {
  const { viewings, active } = useWatchLog();
  return useMemo(() => ({ viewings: viewings.filter((v) => !v.episode).reverse(), watching: active.length }), [viewings, active]);
}
export type { Viewing } from "@/timeline/types";
