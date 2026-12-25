import { createStore } from "~/lib/store";
import { sync } from "~/lib/sync";

/** Whose library is open. Undefined while that is being found out, null when none is. */
export const account = createStore<LibraryProfile | null | undefined>(undefined);
/** The one that was open before signing out. */
export const lastAccount = createStore<LibraryProfile | null>(null);
/** The sign-in screen was asked for while a library is open. */
export const signingIn = createStore(false);

const LOCAL: LibraryProfile = { id: "local", email: null };
/** Versions before 1.3.0 kept the last known films here. */
const OLD = "mc:movies:";
const library = () => window.desktop!.library;

export async function open(profile: LibraryProfile) {
  const { current, last } = await library().open(profile);
  lastAccount.set(last);
  account.set(current);
}

export async function findAccount() {
  const { current, last } = await library().profile();
  lastAccount.set(last);
  if (current || last) { account.set(current); return; }
  // Updated from an older version: whoever used it last is still the owner, online or not.
  const old = Object.keys(localStorage).find((key) => key.startsWith(OLD));
  if (old) await open({ id: old.slice(OLD.length), email: null });
  else account.set(null);
}

export const openWithoutAccount = () => open(lastAccount.get() ?? LOCAL);

export async function close() {
  await library().close();
  account.set(null);
}

/** The first time: everything moves to this computer. Offline, the films this app last saw are used. */
export async function moveIn({ id }: LibraryProfile) {
  if (id === LOCAL.id || (await library().profile()).imported) return;
  const done = await Promise.race([sync(id), new Promise<false>((late) => setTimeout(() => late(false), 8000))]);
  if (done || (await library().summary()).films > 0) return;
  try {
    const movies = JSON.parse(localStorage.getItem(OLD + id) ?? "[]") as Record<string, unknown>[];
    if (movies.length) await library().pull(id, { movies, complete: false });
  } catch (error) { console.error("Could not read the films of the older version:", error); }
}

/** Only after everything arrived. */
export const forgetOldCopy = (id: string) => localStorage.removeItem(OLD + id);
