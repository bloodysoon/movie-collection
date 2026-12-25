import { createStore } from "~/lib/store";
import { cloud, onFilmsChanged, supabase } from "~/lib/supabase";

/**
 * Keeps the films in the account in step with the library on this computer, so the
 * website and friends see the same collection. Everything works without it.
 * Viewings and episodes are only brought in once; they live on this computer.
 */
export interface SyncState { status: "off" | "busy" | "ok" | "failed"; at?: number }
export const syncState = createStore<SyncState>({ status: "off" });

const PAGE = 1000, AGAIN = 60_000;
type Row = Record<string, unknown>;
const missing = (error: { code?: string }) => ["PGRST205", "42P01"].includes(error.code ?? "");
/** Films the account does not accept: it allows each IMDb title only once among all its users. */
const refused = new Set<number>();

async function own(table: string, userId: string, order = "id"): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await cloud(table).select("*").eq("user_id", userId).order(order).range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data as Row[]));
    if (data.length < PAGE) return rows;
  }
}

/** Empty if the account never had such tables. */
async function pastViewings(userId: string) {
  try {
    const [series, episodes, watch_log] = await Promise.all([own("series", userId, "movie_id"), own("episodes", userId), own("watch_log", userId)]);
    return { series, episodes, watch_log };
  } catch (error) {
    if (!missing(error as { code?: string })) throw error;
  }
  try {
    return { series: [], episodes: [], watch_log: await own("watch_log", userId) }; // as version 1.1.0 made it
  } catch (error) {
    if (missing(error as { code?: string })) return null;
    throw error;
  }
}

const changed = new Set<(first: boolean) => void>();
/** Called when films arrived from the account; `first` when it was all of them. */
export const onPulled = (listener: (first: boolean) => void) => { changed.add(listener); return () => { changed.delete(listener); }; };

/** False if there is no session, or the account could not be reached. */
async function round(userId: string): Promise<boolean> {
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.user.id !== userId) { syncState.set({ status: "off" }); return false; }
  syncState.set((now) => ({ ...now, status: "busy" }));
  const library = window.desktop!.library;
  try {
    const { imported } = await library.profile();
    const [movies, activity, history] = await Promise.all([
      own("movies", userId),
      cloud("friend_activity").select("movie_id,activity_type,created_at").eq("user_id", userId).eq("activity_type", "added_watched")
        .order("created_at", { ascending: false }).range(0, PAGE - 1).then(({ data }) => (data ?? []) as Row[]),
      imported ? null : pastViewings(userId),
    ]);
    const plan = await library.pull(userId, { movies, activity, history });
    if (plan.changed || !imported) changed.forEach((listener) => listener(!imported));

    for (const { id, row } of plan.insert) {
      if (refused.has(id)) continue;
      const { data, error } = await cloud("movies").insert({ user_id: userId, ...row }).select("id").single();
      if (error?.code === "23505") { refused.add(id); continue; }
      if (error) throw error;
      await library.pushed({ id, cloudId: data.id as number, changes: row });
    }
    for (const { id, cloudId, changes } of plan.update) {
      const { error } = await cloud("movies").update(changes).eq("id", cloudId).eq("user_id", userId);
      if (error) throw error;
      await library.pushed({ id, cloudId, changes });
    }
    if (plan.remove.length) {
      const { error } = await cloud("movies").delete().in("id", plan.remove).eq("user_id", userId);
      if (error) throw error;
      for (const removed of plan.remove) await library.pushed({ removed });
    }
    syncState.set({ status: "ok", at: Date.now() });
    return true;
  } catch (error) {
    console.warn("Could not reach the account:", error);
    syncState.set((now) => ({ ...now, status: "failed" }));
    return false;
  }
}

let running: Promise<boolean> | null = null, repeat = false;

/** One at a time; asking again meanwhile adds one more round. */
export function sync(userId: string): Promise<boolean> {
  if (running) { repeat = true; return running; }
  running = (async () => {
    let done: boolean;
    do { repeat = false; done = await round(userId); } while (repeat && done);
    return done;
  })().finally(() => { running = null; });
  return running;
}

/** While a library is open: at start, on coming back, and shortly after every change. */
export function keepInStep(userId: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = () => { clearTimeout(timer); timer = setTimeout(() => void sync(userId), 1200); };
  const back = () => { const { status, at = 0 } = syncState.get(); if (status === "failed" || Date.now() - at > AGAIN) void sync(userId); };
  const off = onFilmsChanged(soon);
  window.addEventListener("focus", back);
  window.addEventListener("online", back);
  void sync(userId);
  return () => { clearTimeout(timer); off(); window.removeEventListener("focus", back); window.removeEventListener("online", back); };
}
