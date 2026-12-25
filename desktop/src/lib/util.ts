export const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(" ");

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export const splitList = (value?: string | null) =>
  (value ?? "").split(",").map((item) => item.trim()).filter((item) => item && item !== "N/A");

/** OMDb writes "N/A" for anything it does not know. */
export const known = (value?: string | null) => (value && value !== "N/A" ? value : null);

export const imdbUrl = (id?: string | null) =>
  id ? `https://www.imdb.com/title/${encodeURIComponent(id)}/` : null;

export function relativeTime(date: string | number) {
  const minutes = Math.floor((Date.now() - new Date(date).getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function groupByDay<T extends { created_at: string }>(items: T[]) {
  const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const date = new Date(item.created_at);
    const day = startOfDay(date);
    const label =
      day === startOfDay(today) ? "Today"
      : day === yesterday.getTime() ? "Yesterday"
      : date.toLocaleDateString("en-US", {
          month: "long", day: "numeric",
          ...(date.getFullYear() !== today.getFullYear() && { year: "numeric" }),
        });
    const group = groups.get(label);
    if (group) group.push(item);
    else groups.set(label, [item]);
  }
  return [...groups].map(([label, entries]) => ({ label, items: entries }));
}

/** Stable hue for people and films without artwork. */
export function hueOf(text: string) {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return hash % 360;
}
