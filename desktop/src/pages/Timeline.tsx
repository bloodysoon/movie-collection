import { useEffect } from "react";
import { TimelinePage, useWatchLog } from "@/timeline";
import { ambient } from "~/state/ui";

/** Fills the window beside the sidebar; the page inside does its own scrolling. */
export function Timeline({ covered, inert }: { covered: boolean; inert: boolean }) {
  const { active, viewings } = useWatchLog();
  const light = active[0]?.movie.poster ?? viewings.at(-1)?.movie.poster ?? null;
  useEffect(() => { if (!inert) ambient.set(light); }, [light, inert]);
  return <main className="screen timeline-screen" data-covered={covered || undefined} inert={inert}><TimelinePage /></main>;
}
