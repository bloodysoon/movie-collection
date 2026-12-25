import { useMemo, type ReactNode } from "react";
import { useWatchLog, WatchLogProvider, type Library } from "@/timeline";
import type { Movie } from "@/types/movie";
import { useLibrary } from "~/state/library";
import { go } from "~/state/nav";
import { openSpotlight, toast } from "~/state/ui";

const openMovie: Library["openMovie"] = (movie) => go({ page: "movie", id: movie.id });
const addTitle = (query?: string) => openSpotlight(undefined, query);

/** The watch log is shared with the website; this connects it to the app around it. */
export function TimelineProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const { movies, loading, update, add } = useLibrary();
  const library = useMemo<Library>(() => ({ userId, movies, loading, updateMovie: update, notify: toast, openMovie, addTitle, selfContained: true,
    addMovie: async (data) => {
      const { movie, error } = await add(data, null);
      if (error) toast(error, "error");
      return movie ?? null;
    },
  }), [userId, movies, loading, update, add]);
  return <WatchLogProvider library={library}>{children}</WatchLogProvider>;
}

/** Everything that was watched, newest first. */
export function useHistory() {
  const { viewings, active, seasonsOf } = useWatchLog();
  return useMemo(() => ({ viewings: [...viewings].reverse(), active, isSeries: (movie: Movie) => seasonsOf(movie.id) !== null }), [viewings, active, seasonsOf]);
}
export type { Viewing } from "@/timeline/types";
