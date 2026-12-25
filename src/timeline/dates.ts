/** Calendar days as "2026-12-25" in local time, so nothing shifts between time zones. */
export type Day = string;

const pad = (n: number) => String(n).padStart(2, "0");
export const toDay = (date: Date): Day => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const fromDay = (day: Day) => { const [y, m, d] = day.split("-").map(Number); return new Date(y, m - 1, d); };
export const today = () => toDay(new Date());
export const addDays = (day: Day, count: number) => { const date = fromDay(day); date.setDate(date.getDate() + count); return toDay(date); };
/** Whole days since 1970, for differences and weeks. */
export const dayNumber = (day: Day) => { const [y, m, d] = day.split("-").map(Number); return Date.UTC(y, m - 1, d) / 86_400_000; };
/** Monday is 0. */
export const weekday = (day: Day) => (((dayNumber(day) + 3) % 7) + 7) % 7;

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function formatDay(day: Day) {
  if (day === today()) return "Today";
  if (day === addDays(today(), -1)) return "Yesterday";
  const date = fromDay(day);
  return date.toLocaleDateString("en-US", {
    month: "short", day: "numeric", ...(date.getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
  });
}

/** From a day number back to its parts. */
export const fromNumber = (n: number) => new Date(n * 86_400_000);
export const dayOf = (n: number): Day => fromNumber(n).toISOString().slice(0, 10);
export const numberOf = (year: number, month: number, date: number) => Date.UTC(year, month, date) / 86_400_000;

/** "21:05" to minutes after midnight. Seconds, if the database adds them, are ignored. */
export const minutesOfDay = (time: string | null | undefined) => {
  if (!time) return null;
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};
export const clock = (minutes: number) => {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};
export const nowClock = () => { const now = new Date(); return `${pad(now.getHours())}:${pad(now.getMinutes())}`; };
/** Minutes since 1970 on the local clock. */
export const thisMinute = () => dayNumber(today()) * 1440 + minutesOfDay(nowClock())!;
export const span = (minutes: number) => (minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ""}`);

/** "Fri, 25 December 2026" */
export function longDay(day: Day | number) {
  const date = fromNumber(typeof day === "number" ? day : dayNumber(day));
  return `${WEEKDAYS[(date.getUTCDay() + 6) % 7].slice(0, 3)}, ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}
