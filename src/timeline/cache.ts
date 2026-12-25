import type { Entry, Episode } from "./types";

/** The last known state of the log, so the timeline opens at once. Too large for localStorage after a few years. */
export interface Stored {
  synced: boolean;
  entries: Entry[];
  episodes: Episode[];
  /** Series and how many seasons each has. */
  series: Array<[movieId: number, seasons: number]>;
  /** When films were marked as watched. */
  marked: Array<[movieId: number, at: string]>;
}

export const EMPTY: Stored = { synced: false, entries: [], episodes: [], series: [], marked: [] };
const NAME = "movie-collection", STORE = "timeline";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode), request = act(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  } finally { db.close(); }
}

const oldKey = (userId: string) => `mc:watch:${userId}`;

/** What version 1.1.0 kept in localStorage: dates only. */
function readOld(userId: string): Stored | null {
  try {
    const old = JSON.parse(localStorage.getItem(oldKey(userId)) ?? "null") as { entries: Array<Pick<Entry, "id" | "movie_id" | "started_on" | "finished_on" | "local">> } | null;
    if (!old) return null;
    return {
      ...EMPTY,
      entries: old.entries.filter((e) => e.local).map((e) => ({
        ...e, episode_id: null, state: e.finished_on ? "completed" : "watching", started_at: null, finished_at: null, rewatch: null, rating: null, note: null,
      })),
    };
  } catch { return null; }
}

export async function readCache(userId: string): Promise<Stored> {
  try {
    return (await run<Stored | undefined>("readonly", (s) => s.get(userId) as IDBRequest<Stored | undefined>)) ?? readOld(userId) ?? EMPTY;
  } catch (error) {
    console.error("Could not read the saved timeline:", error);
    return readOld(userId) ?? EMPTY;
  }
}

export async function writeCache(userId: string, value: Stored) {
  try {
    await run("readwrite", (s) => s.put(value, userId));
    localStorage.removeItem(oldKey(userId));
  } catch (error) { console.error("Could not save the timeline on this device:", error); }
}

/** After signing out. Keeps anything that exists nowhere else. */
export async function clearCache(userId: string) {
  const entries = (await readCache(userId)).entries.filter((e) => e.local);
  try {
    if (entries.length) await writeCache(userId, { ...EMPTY, entries });
    else { await run("readwrite", (s) => s.delete(userId)); localStorage.removeItem(oldKey(userId)); }
  } catch (error) { console.error("Could not clear the saved timeline:", error); }
}
