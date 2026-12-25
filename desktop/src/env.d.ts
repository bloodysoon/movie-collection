/// <reference types="vite/client" />

declare const process: { env: Record<string, string | undefined> };

type ThemeSource = "light" | "dark" | "system";

interface UpdateState {
  status: "off" | "idle" | "checking" | "latest" | "available" | "downloading" | "installing";
  current: string;
  version?: string;
  notes?: string;
  progress?: number;
  checkedAt?: number;
  error?: "check" | "download" | "none";
}

interface LibraryProfile { id: string; email: string | null }
interface LibraryQuestion {
  table: string;
  action: "select" | "insert" | "upsert" | "update" | "delete";
  filters: Array<[column: string, how: "eq" | "gte" | "in", value: unknown]>;
  values?: unknown;
  order?: [column: string, ascending: boolean];
  range?: [from: number, to: number];
  conflict?: string[];
  count?: boolean;
}
interface LibraryAnswer { data: unknown; count: number | null; error: { code: string; message: string } | null }
type LibraryRow = Record<string, unknown>;
interface LibraryPlan {
  /** Films added or changed here. */
  changed: number;
  insert: Array<{ id: number; row: LibraryRow }>;
  update: Array<{ id: number; cloudId: number; changes: LibraryRow }>;
  remove: number[];
}
interface LibraryProfiles { current: LibraryProfile | null; last: LibraryProfile | null; imported: boolean }

/** The database on this computer, see electron/database.cjs. */
interface LocalLibrary {
  ask(question: LibraryQuestion): Promise<LibraryAnswer>;
  pull(userId: string, cloud: { movies: LibraryRow[]; activity?: LibraryRow[]; history?: Record<"series" | "episodes" | "watch_log", LibraryRow[]> | null; complete?: boolean }): Promise<LibraryPlan>;
  pushed(change: { id: number; cloudId: number; changes: LibraryRow } | { removed: number }): Promise<void>;
  profile(): Promise<LibraryProfiles>;
  open(profile: LibraryProfile): Promise<LibraryProfiles>;
  close(): Promise<LibraryProfiles>;
  summary(): Promise<{ file: string; films: number; viewings: number; backup: string | null }>;
  /** The date of the copy that replaced a damaged library, "none" if there was no copy. */
  recovered(): Promise<string | null>;
  show(): void;
  saveCopy(): Promise<"saved" | "canceled" | "failed">;
  restore(): Promise<"restored" | "canceled" | "wrong" | "failed">;
}

interface Window {
  desktop?: {
    library: LocalLibrary;
    getTheme(): Promise<ThemeSource>;
    setTheme(theme: ThemeSource): void;
    setOverPicture(value: boolean): void;
    focus(): void;
    getUpdate(): Promise<UpdateState>;
    checkForUpdate(): void;
    installUpdate(): void;
    onUpdate(listener: (state: UpdateState) => void): () => void;
    onNavigate(listener: (direction: "back" | "forward") => void): () => void;
  };
}
