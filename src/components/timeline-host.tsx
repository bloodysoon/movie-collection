"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAddMovie } from "@/contexts/add-movie-context";
import { useAuth } from "@/contexts/auth-context";
import { useMovieCollection } from "@/contexts/movie-collection-context";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { LogSheet, ViewingSheet, WatchLogProvider, type Library } from "@/timeline";
import type { Movie } from "@/types/movie";

/** The watch log is shared with the desktop app; this connects it to the website. */
export function TimelineHost({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { movies, loading, updateMovie: updateLocal, addMovie: insertMovie } = useMovieCollection();
  const { openDrawer } = useAddMovie();
  const userId = user?.id ?? "";

  const [message, setMessage] = useState<{ text: string; tone: "ok" | "error" } | null>(null);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), message.tone === "error" ? 6000 : 3000);
    return () => clearTimeout(timer);
  }, [message]);
  const notify = useCallback<Library["notify"]>((text, tone = "ok") => setMessage({ text, tone }), []);

  const latest = useRef(movies);
  useEffect(() => { latest.current = movies; }, [movies]);
  const updateMovie = useCallback<Library["updateMovie"]>(async (id, given) => {
    // An opinion belongs to a film you have seen
    const changes: Partial<Movie> = given.status === "watchlist" ? { ...given, liked: null } : given;
    const old = latest.current.find((movie) => movie.id === id);
    updateLocal(id, changes);
    const { error } = await supabase.from("movies").update(changes).eq("id", id).eq("user_id", userId);
    if (!error) return true;
    console.error("Could not update the movie:", error);
    if (old) updateLocal(id, Object.fromEntries(Object.keys(changes).map((key) => [key, old[key as keyof Movie]])) as Partial<Movie>);
    notify(`Couldn’t save ${old?.title ?? "that title"}. Try again.`, "error");
    return false;
  }, [notify, updateLocal, userId]);

  const addMovie = useCallback<Library["addMovie"]>(async (data) => {
    try {
      return await insertMovie(data);
    } catch (error) {
      console.error("Could not add the movie:", error);
      const taken = (error as { code?: string }).code === "23505";
      notify(taken ? `${data.title} is already in a collection.` : `Couldn’t add ${data.title}. Try again.`, "error");
      return null;
    }
  }, [insertMovie, notify]);

  const openMovie = useCallback((movie: Movie) => router.push(`/movie/${movie.id}`), [router]);
  const library = useMemo<Library>(
    () => ({ userId, movies, loading: loading || authLoading || !userId, updateMovie, addMovie, notify, openMovie, addTitle: openDrawer }),
    [userId, movies, loading, authLoading, updateMovie, addMovie, notify, openMovie, openDrawer],
  );

  return (
    <WatchLogProvider library={library}>
      {children}
      {user && <><LogSheet /><ViewingSheet /></>}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-28 z-[210] flex justify-center">
        {message && (
          <p className={cn("animate-fade-in rounded-xl border bg-[#121B28] px-4 py-2.5 text-sm text-[#E2E5EB] shadow-2xl", message.tone === "error" ? "border-red-800/70" : "border-[#283A52]")}>{message.text}</p>
        )}
      </div>
    </WatchLogProvider>
  );
}
