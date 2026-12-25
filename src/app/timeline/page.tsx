"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/auth-context";
import { useMovieCollection } from "@/contexts/movie-collection-context";
import { TimelinePage } from "@/timeline";

export default function Page() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { error, movies, refreshMovies } = useMovieCollection();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (!user) return null;
  if (error && !movies.length) {
    return (
      <section className="px-4 py-10 text-center">
        <p role="alert" className="text-sm text-red-400">{error}</p>
        <button type="button" onClick={() => void refreshMovies()} className="mt-4 rounded-lg bg-[#74603D] px-4 py-2 text-sm font-medium text-[#F4EDE2] hover:bg-[#866F49]">Try Again</button>
      </section>
    );
  }
  return <div className="timeline-screen"><TimelinePage /></div>;
}
