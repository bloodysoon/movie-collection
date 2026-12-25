import type { Movie } from "@/types/movie";
import { createStore } from "~/lib/store";


/* ── Spotlight ── */
export const spotlight = createStore<{ open: boolean; imdbId?: string; query?: string }>({ open: false });
export const openSpotlight = (imdbId?: string, query?: string) => spotlight.set({ open: true, imdbId, query });

/* ── Sheets ── */
export const editor = createStore<{ open: boolean; movie?: Movie; title?: string }>({ open: false });

export const share = createStore(false);
export const recommend = createStore<Movie | null>(null);

/* ── Movie menu (right click or •••) ── */
export interface MenuAnchor { x: number; y: number; align: "start" | "end" }
export const movieMenu = createStore<{ id: number; origin?: string; anchor: MenuAnchor } | null>(null);

/* ── Confirmation ── */
export interface Confirmation { title: string; body: string; action: string; resolve: (ok: boolean) => void }
export const confirmation = createStore<Confirmation | null>(null);
export const confirm = (options: Omit<Confirmation, "resolve">) =>
  new Promise<boolean>((resolve) => confirmation.set({ ...options, resolve }));

/* ── Toasts ── */
export interface Toast { id: number; text: string; tone: "ok" | "error"; leaving?: boolean }
export const toasts = createStore<Toast[]>([]);
let toastId = 0;
export function toast(text: string, tone: Toast["tone"] = "ok") {
  const id = ++toastId;
  toasts.set((list) => [...list.slice(-2), { id, text, tone }]);
  setTimeout(() => toasts.set((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t))), tone === "error" ? 5000 : 2600);
  setTimeout(() => toasts.set((list) => list.filter((t) => t.id !== id)), tone === "error" ? 5400 : 3000);
}

/* ── Ambient light: the window takes its colour from this poster ── */
export const ambient = createStore<string | null>(null);

/* ── Preferences ── */
const POSTER_SIZE = "mc:poster-size";
export const posterSize = createStore(Number(localStorage.getItem(POSTER_SIZE)) || 168);
export function setPosterSize(size: number) {
  localStorage.setItem(POSTER_SIZE, String(size));
  posterSize.set(size);
}
