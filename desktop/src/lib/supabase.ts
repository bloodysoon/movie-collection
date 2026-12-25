import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Takes the place of `src/lib/supabase.ts` in this app (see vite.config.mts). The
 * collection and the timeline are read from and written to the library on this
 * computer; friends, sharing and sign-in still go to the server.
 */
export const supabase: SupabaseClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

/** The same tables in the account, for keeping both in step. */
export const cloud = supabase.from.bind(supabase);

const HERE = new Set(["movies", "series", "episodes", "watch_log", "friend_activity"]);
const KEYS: Record<string, string[]> = { series: ["movie_id"] };

const listeners = new Set<() => void>();
/** Called after films changed on this computer. */
export const onFilmsChanged = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

type Row = Record<string, unknown>;

/** The part of the Supabase query builder that this app uses. */
class Question implements PromiseLike<LibraryAnswer> {
  private question: LibraryQuestion;
  private only?: "one" | "maybe";
  constructor(table: string) { this.question = { table, action: "select", filters: [] }; }

  select(_columns?: string, options?: { count?: "exact" }) { if (options?.count) this.question.count = true; return this; }
  insert(values: Row | Row[]) { return this.write("insert", values); }
  update(values: Row) { this.question.action = "update"; this.question.values = values; return this; }
  delete() { this.question.action = "delete"; return this; }
  upsert(values: Row | Row[], options?: { onConflict?: string }) {
    this.question.conflict = options?.onConflict?.split(",") ?? KEYS[this.question.table] ?? ["id"];
    return this.write("upsert", values);
  }
  eq(column: string, value: unknown) { return this.filter(column, "eq", value); }
  gte(column: string, value: unknown) { return this.filter(column, "gte", value); }
  in(column: string, value: unknown[]) { return this.filter(column, "in", value); }
  order(column: string, options?: { ascending?: boolean }) { this.question.order = [column, options?.ascending ?? true]; return this; }
  range(from: number, to: number) { this.question.range = [from, to]; return this; }
  limit(count: number) { return this.range(0, count - 1); }
  single() { this.only = "one"; return this; }
  maybeSingle() { this.only = "maybe"; return this; }

  then<A = LibraryAnswer, B = never>(done?: ((answer: LibraryAnswer) => A | PromiseLike<A>) | null, failed?: ((reason: unknown) => B | PromiseLike<B>) | null) {
    return this.ask().then(done, failed);
  }

  private write(action: "insert" | "upsert", values: Row | Row[]) { this.question.action = action; this.question.values = Array.isArray(values) ? values : [values]; return this; }
  private filter(column: string, how: "eq" | "gte" | "in", value: unknown) { this.question.filters.push([column, how, value]); return this; }
  private async ask(): Promise<LibraryAnswer> {
    const { table, action } = this.question;
    const answer = await window.desktop!.library.ask(this.question);
    if (!answer.error && table === "movies" && action !== "select") listeners.forEach((listener) => listener());
    if (!this.only || answer.error) return answer;
    const row = (answer.data as Row[])[0] ?? null;
    return row || this.only === "maybe" ? { ...answer, data: row } : { data: null, count: null, error: { code: "PGRST116", message: "Not found" } };
  }
}

supabase.from = ((table: string) => (HERE.has(table) ? new Question(table) : cloud(table))) as typeof supabase.from;
