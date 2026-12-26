// The library on this computer: one SQLite file with films, series and viewings.
// It is the main copy. When someone is signed in, films are also kept in step with
// their account (see src/lib/sync.ts), and nothing the account does deletes rows here.
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

/** Owner of everything added before anyone signed in. */
const LOCAL = "local";
const KEEP_BACKUPS = 14;

const FILM = [
  "title", "year", "genre", "rating", "status", "is_favorite", "liked", "notes", "actors", "director", "plot", "poster",
  "imdb_id", "runtime", "language", "country", "awards", "metascore", "imdb_rating",
];
const VIEWING = ["movie_id", "episode_id", "state", "started_on", "started_at", "finished_on", "finished_at", "rewatch", "rating", "note"];
const EPISODE = ["movie_id", "season", "number", "title", "aired_on", "minutes", "imdb_id"];

/** What the interface may ask for: every column it can see. */
const TABLES = {
  movies: ["id", "user_id", ...FILM, "created_at", "updated_at"],
  series: ["movie_id", "user_id", "seasons"],
  episodes: ["id", "user_id", ...EPISODE],
  watch_log: ["id", "user_id", ...VIEWING, "created_at", "updated_at"],
  friend_activity: ["id", "user_id", "movie_id", "activity_type", "created_at"],
};
const BOOLEANS = new Set(["is_favorite", "liked", "rewatch"]);

const SCHEMA = `
  CREATE TABLE movies (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL,
    title TEXT NOT NULL, year INTEGER, genre TEXT, rating REAL, status TEXT NOT NULL DEFAULT 'watchlist',
    is_favorite INTEGER NOT NULL DEFAULT 0, liked INTEGER, notes TEXT, actors TEXT, director TEXT, plot TEXT, poster TEXT,
    imdb_id TEXT, runtime TEXT, language TEXT, country TEXT, awards TEXT, metascore TEXT, imdb_rating TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    cloud_id INTEGER,  -- the same film in the account
    cloud_row TEXT,    -- what the account held when both last agreed
    UNIQUE (user_id, imdb_id)
  );
  CREATE TABLE series (
    movie_id INTEGER PRIMARY KEY REFERENCES movies(id) ON DELETE CASCADE, user_id TEXT NOT NULL, seasons INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE episodes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL,
    movie_id INTEGER NOT NULL REFERENCES series(movie_id) ON DELETE CASCADE,
    season INTEGER NOT NULL, number INTEGER NOT NULL, title TEXT, aired_on TEXT, minutes INTEGER, imdb_id TEXT,
    UNIQUE (movie_id, season, number)
  );
  CREATE TABLE watch_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL,
    movie_id INTEGER NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
    episode_id INTEGER REFERENCES episodes(id) ON DELETE CASCADE,
    state TEXT NOT NULL CHECK (state IN ('watching', 'completed', 'on_hold', 'dropped') AND (state = 'completed') = (finished_on IS NOT NULL)),
    started_on TEXT, started_at TEXT, finished_on TEXT, finished_at TEXT, rewatch INTEGER,
    rating REAL CHECK (rating IS NULL OR rating BETWEEN 0 AND 10), note TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    CHECK (started_on IS NULL OR finished_on IS NULL OR finished_on >= started_on)
  );
  -- When films were marked as watched: the date shown for those without a viewing
  CREATE TABLE friend_activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL,
    movie_id INTEGER NOT NULL REFERENCES movies(id) ON DELETE CASCADE, activity_type TEXT NOT NULL, created_at TEXT NOT NULL
  );
  -- Deleted here, still to be deleted in the account
  CREATE TABLE removed (cloud_id INTEGER PRIMARY KEY, user_id TEXT NOT NULL);
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
  CREATE INDEX movies_cloud ON movies (user_id, cloud_id);
  CREATE INDEX episodes_movie ON episodes (movie_id);
  CREATE INDEX log_changed ON watch_log (user_id, updated_at);
  CREATE INDEX log_movie ON watch_log (movie_id);
  CREATE INDEX log_episode ON watch_log (episode_id);
  CREATE INDEX activity_movie ON friend_activity (movie_id);
  PRAGMA user_version = 1;
`;

const now = () => new Date().toISOString();
const store = (value) => (value === undefined ? null : typeof value === "boolean" ? Number(value) : value);
const show = (row) => {
  const out = {};
  for (const key in row) if (key !== "cloud_id" && key !== "cloud_row") out[key] = BOOLEANS.has(key) && row[key] !== null ? row[key] === 1 : row[key];
  return out;
};
const list = (items) => items.map(() => "?").join(", ");

class Refused extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Is this file a healthy library? */
function healthy(file) {
  let db;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    return db.prepare("PRAGMA quick_check").get().quick_check === "ok" && db.prepare("PRAGMA user_version").get().user_version >= 1
      && db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('movies', 'series', 'episodes', 'watch_log', 'meta')").get().n === 5;
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

exports.openLibrary = (folder) => {
  const file = path.join(folder, "library.db"), backups = path.join(folder, "backups");
  let db, recovered = null;

  const run = (sql, ...values) => db.prepare(sql).run(...values);
  const one = (sql, ...values) => db.prepare(sql).get(...values);
  const all = (sql, ...values) => db.prepare(sql).all(...values);

  const together = (work) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  };

  const connect = () => {
    db = new DatabaseSync(file);
    db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;");
    if (one("PRAGMA user_version").user_version === 0) db.exec(`BEGIN; ${SCHEMA} COMMIT;`);
  };
  const disconnect = () => { try { db?.close(); } catch { /* already closed */ } db = undefined; };
  const withoutJournal = () => { for (const end of ["-wal", "-shm"]) fs.rmSync(file + end, { force: true }); };

  /* ── Copies ── */

  const saveCopy = (target) => {
    // Written beside the target first, so a failed copy never replaces a good one
    const draft = `${target}.part`;
    fs.rmSync(draft, { force: true });
    run("VACUUM INTO ?", draft);
    fs.renameSync(draft, target);
  };

  const backupList = () => {
    try {
      return fs.readdirSync(backups).filter((name) => /^library-\d{4}-\d\d-\d\d\.db$/.test(name)).sort().reverse();
    } catch {
      return [];
    }
  };

  /** Once a day, the last two weeks are kept. */
  const backUp = () => {
    try {
      if (one("SELECT count(*) AS n FROM movies").n === 0) return;
      const target = path.join(backups, `library-${new Date().toLocaleDateString("sv")}.db`);
      if (fs.existsSync(target)) return;
      fs.mkdirSync(backups, { recursive: true });
      saveCopy(target);
      for (const old of backupList().slice(KEEP_BACKUPS)) fs.rmSync(path.join(backups, old), { force: true });
    } catch (error) {
      console.error("Could not back up the library:", error);
    }
  };

  /* ── Opening ── */

  fs.mkdirSync(folder, { recursive: true });
  if (fs.existsSync(file) && fs.statSync(file).size > 0) {
    // Opening it normally first lets SQLite finish what a power cut interrupted.
    let fine = false;
    try {
      connect();
      fine = one("PRAGMA quick_check").quick_check === "ok";
    } catch (error) {
      console.error("The library is damaged:", error);
    }
    if (!fine) {
      disconnect();
      // Kept, not deleted: it may still be possible to save something from it.
      const aside = path.join(folder, `library-damaged-${Date.now()}.db`);
      fs.renameSync(file, aside);
      if (fs.existsSync(`${file}-wal`)) fs.renameSync(`${file}-wal`, `${aside}-wal`);
      withoutJournal();
      const good = backupList().find((name) => healthy(path.join(backups, name)));
      if (good) fs.copyFileSync(path.join(backups, good), file);
      recovered = good ? good.slice(8, 18) : "none";
    }
  }
  if (!db) connect();
  backUp();

  /* ── Whose library is open ── */

  const meta = (key) => {
    const row = one("SELECT value FROM meta WHERE key = ?", key);
    return row ? JSON.parse(row.value) : null;
  };
  const setMeta = (key, value) => run("INSERT INTO meta VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", key, JSON.stringify(value));

  const profile = () => {
    const current = meta("profile"), last = meta("last");
    return { current, last, imported: current ? !!meta(`imported:${current.id}`) : false };
  };

  /** The same film twice: everything known about `from` moves to `to`. */
  const mergeFilm = (from, to) => {
    const show = one("SELECT * FROM series WHERE movie_id = ?", from);
    if (show) {
      run("INSERT INTO series VALUES (?, ?, ?) ON CONFLICT (movie_id) DO UPDATE SET seasons = max(seasons, excluded.seasons)", to, show.user_id, show.seasons);
      for (const e of all("SELECT * FROM episodes WHERE movie_id = ?", from)) {
        const same = one("SELECT id FROM episodes WHERE movie_id = ? AND season = ? AND number = ?", to, e.season, e.number);
        if (same) run("UPDATE watch_log SET episode_id = ? WHERE episode_id = ?", same.id, e.id);
        else run("UPDATE episodes SET movie_id = ? WHERE id = ?", to, e.id);
      }
    }
    const logged = run("UPDATE watch_log SET movie_id = ?, updated_at = ? WHERE movie_id = ?", to, now(), from).changes;
    run("UPDATE friend_activity SET movie_id = ? WHERE movie_id = ?", to, from);
    if (logged || one("SELECT status FROM movies WHERE id = ?", from).status === "watched") run("UPDATE movies SET status = (SELECT status FROM movies WHERE id = ?) WHERE id = ? AND status <> 'watched'", from, to);
    run("DELETE FROM movies WHERE id = ?", from);
  };

  const openProfile = ({ id, email }) => together(() => {
    if (id !== LOCAL) {
      // What was added without an account belongs to the first one that signs in.
      for (const film of all("SELECT id, imdb_id FROM movies WHERE user_id = ? AND imdb_id IS NOT NULL", LOCAL)) {
        const same = one("SELECT id FROM movies WHERE user_id = ? AND imdb_id = ?", id, film.imdb_id);
        if (same) mergeFilm(film.id, same.id);
      }
      for (const table of Object.keys(TABLES)) run(`UPDATE ${table} SET user_id = ? WHERE user_id = ?`, id, LOCAL);
    }
    setMeta("profile", { id, email: email ?? null });
    setMeta("last", { id, email: email ?? null });
    return profile();
  });

  /* ── Questions from the interface ── */

  const known = (table, column) => {
    if (!TABLES[table].includes(column)) throw new Refused("42703", `No column ${column} in ${table}`);
    return column;
  };

  const where = (table, filters = []) => {
    const parts = [], values = [];
    for (const [column, how, value] of filters) {
      known(table, column);
      if (how === "eq") { parts.push(`${column} IS ?`); values.push(store(value)); }
      else if (how === "gte") { parts.push(`${column} >= ?`); values.push(store(value)); }
      else if (how === "in") { parts.push(`${column} IN (${list(value)})`); values.push(...value.map(store)); }
      else throw new Refused("42601", `Unknown filter ${how}`);
    }
    // Never touches a whole table by accident
    if (!parts.length) throw new Refused("42601", "A filter is required");
    return { sql: ` WHERE ${parts.join(" AND ")}`, values };
  };

  const noteActivity = (film, before) => {
    if (before?.status === film.status) return;
    run("INSERT INTO friend_activity (user_id, movie_id, activity_type, created_at) VALUES (?, ?, ?, ?)", film.user_id, film.id, film.status === "watched" ? "added_watched" : "added_watchlist", now());
  };

  const insertRow = (table, row, conflict) => {
    const at = now(), full = { ...row };
    if (table === "movies" || table === "watch_log") { full.created_at ??= at; full.updated_at ??= at; }
    const columns = Object.keys(full).filter((column) => full[column] !== undefined).map((column) => known(table, column));
    const update = conflict && ` ON CONFLICT (${conflict.map((c) => known(table, c)).join(", ")}) DO UPDATE SET ${columns.filter((c) => c !== "created_at").map((c) => `${c} = excluded.${c}`).join(", ")}`;
    return one(`INSERT INTO ${table} (${columns.join(", ")}) VALUES (${list(columns)})${update || ""} RETURNING *`, ...columns.map((c) => store(full[c])));
  };

  const actions = {
    select({ table, filters, order, range, count }) {
      const { sql, values } = where(table, filters);
      const sort = order ? ` ORDER BY ${known(table, order[0])}${order[1] ? "" : " DESC"}` : "";
      const [from, to] = range ?? [0, 999];
      const data = all(`SELECT * FROM ${table}${sql}${sort} LIMIT ? OFFSET ?`, ...values, to - from + 1, from).map(show);
      return { data, count: count ? one(`SELECT count(*) AS n FROM ${table}${sql}`, ...values).n : null };
    },
    insert({ table, values }) {
      return { data: values.map((row) => {
        const added = insertRow(table, row);
        if (table === "movies") noteActivity(added);
        return show(added);
      }) };
    },
    upsert({ table, values, conflict }) {
      return { data: values.map((row) => show(insertRow(table, row, conflict))) };
    },
    update({ table, values, filters }) {
      const { sql, values: chosen } = where(table, filters);
      const changes = { ...values, ...((table === "movies" || table === "watch_log") && { updated_at: now() }) };
      const columns = Object.keys(changes).map((column) => known(table, column));
      const before = table === "movies" ? new Map(all(`SELECT id, status FROM movies${sql}`, ...chosen).map((film) => [film.id, film])) : null;
      const rows = all(`UPDATE ${table} SET ${columns.map((c) => `${c} = ?`).join(", ")}${sql} RETURNING *`, ...columns.map((c) => store(changes[c])), ...chosen);
      if (before) for (const film of rows) noteActivity(film, before.get(film.id));
      return { data: rows.map(show) };
    },
    delete({ table, filters }) {
      const { sql, values } = where(table, filters);
      if (table === "movies") run(`INSERT OR IGNORE INTO removed SELECT cloud_id, user_id FROM movies${sql} AND cloud_id IS NOT NULL`, ...values);
      return { data: all(`DELETE FROM ${table}${sql} RETURNING *`, ...values).map(show) };
    },
  };

  /** Answers in the form the Supabase client uses, so screens don't care where the rows live. */
  const ask = (question) => {
    try {
      if (!Object.hasOwn(TABLES, question.table) || !Object.hasOwn(actions, question.action)) throw new Refused("42P01", "Unknown table or action");
      const work = () => actions[question.action](question);
      return { count: null, error: null, ...(question.action === "select" ? work() : together(work)) };
    } catch (error) {
      const code = error.code === "ERR_SQLITE_ERROR" ? (/UNIQUE/.test(error.message) ? "23505" : "SQLITE") : error.code ?? "UNKNOWN";
      return { data: null, count: null, error: { code, message: error.message } };
    }
  };

  /* ── Keeping films in step with the account ── */

  const cloudValue = (row, column) => {
    const value = row?.[column] ?? null;
    if (value === null) return column === "is_favorite" ? 0 : column === "status" ? "watchlist" : null;
    return BOOLEANS.has(column) ? Number(value) : column === "rating" || column === "year" ? Number(value) : value;
  };
  const snapshot = (row) => Object.fromEntries(FILM.map((column) => [column, cloudValue(row, column)]));

  /**
   * Brings in what changed in the account and returns what it should be told.
   * Where both sides changed the same thing, this computer wins.
   */
  const pull = (userId, { movies, activity = [], history = null, complete = true }) => together(() => {
    const plan = { changed: 0, insert: [], update: [], remove: [] };
    const removed = new Set(all("SELECT cloud_id FROM removed WHERE user_id = ?", userId).map((r) => r.cloud_id));
    const first = !meta(`imported:${userId}`), here = new Map(), dated = new Set();

    for (const row of movies) {
      if (removed.has(row.id)) continue;
      const cloud = snapshot(row);
      const film = one("SELECT * FROM movies WHERE user_id = ? AND cloud_id = ?", userId, row.id)
        ?? (cloud.imdb_id
          ? one("SELECT * FROM movies WHERE user_id = ? AND imdb_id = ?", userId, cloud.imdb_id)
          : one("SELECT * FROM movies WHERE user_id = ? AND cloud_id IS NULL AND imdb_id IS NULL AND title = ? AND year IS ?", userId, cloud.title, cloud.year));
      if (!film) {
        const free = !one("SELECT 1 FROM movies WHERE id = ?", row.id);
        const columns = [...(free ? ["id"] : []), "user_id", ...FILM, "created_at", "updated_at", "cloud_id", "cloud_row"];
        const values = [...(free ? [row.id] : []), userId, ...FILM.map((c) => cloud[c]), row.created_at ?? now(), row.updated_at ?? now(), row.id, JSON.stringify(cloud)];
        const id = Number(run(`INSERT INTO movies (${columns.join(", ")}) VALUES (${list(columns)})`, ...values).lastInsertRowid);
        here.set(row.id, id);
        dated.add(row.id);
        plan.changed++;
        continue;
      }
      here.set(row.id, film.id);
      const agreed = film.cloud_id === row.id ? JSON.parse(film.cloud_row) : null;
      // Never in step before: keep what is here and fill in what is missing.
      const taken = FILM.filter((c) => cloud[c] !== film[c] && (agreed ? cloud[c] !== agreed[c] && film[c] === agreed[c] : film[c] === null));
      if (taken.length) {
        run(`UPDATE OR IGNORE movies SET ${taken.map((c) => `${c} = ?`).join(", ")}, updated_at = ? WHERE id = ?`, ...taken.map((c) => cloud[c]), now(), film.id);
        plan.changed++;
        if (taken.includes("status")) dated.add(row.id);
      }
      if (film.cloud_id !== row.id || JSON.stringify(cloud) !== film.cloud_row) run("UPDATE movies SET cloud_id = ?, cloud_row = ? WHERE id = ?", row.id, JSON.stringify(cloud), film.id);
    }

    for (const row of activity) {
      const id = here.get(row.movie_id);
      if (id && (first || dated.has(row.movie_id))) run("INSERT INTO friend_activity (user_id, movie_id, activity_type, created_at) VALUES (?, ?, ?, ?)", userId, id, row.activity_type, row.created_at);
    }

    if (complete && first) {
      if (history) bringHistory(userId, history, here);
      setMeta(`imported:${userId}`, now());
    }

    if (complete) {
      const there = new Set(movies.map((row) => row.id));
      for (const film of all("SELECT * FROM movies WHERE user_id = ?", userId)) {
        const mine = Object.fromEntries(FILM.map((c) => [c, film[c]]));
        const asSent = Object.fromEntries(FILM.map((c) => [c, BOOLEANS.has(c) && mine[c] !== null ? mine[c] === 1 : mine[c]]));
        if (film.cloud_id === null) plan.insert.push({ id: film.id, row: asSent });
        // Deleted in the account: it stays here, and is not put back there.
        else if (there.has(film.cloud_id)) {
          const agreed = JSON.parse(film.cloud_row), changes = Object.fromEntries(FILM.filter((c) => mine[c] !== agreed[c]).map((c) => [c, asSent[c]]));
          if (Object.keys(changes).length) plan.update.push({ id: film.id, cloudId: film.cloud_id, changes });
        }
      }
      for (const id of removed) {
        if (there.has(id)) plan.remove.push(id);
        else run("DELETE FROM removed WHERE cloud_id = ?", id);
      }
    }
    return plan;
  });

  /** Viewings and episodes the account already had, once. */
  const bringHistory = (userId, { series, episodes, watch_log: log }, here) => {
    const episodeIds = new Map();
    for (const s of series) if (here.has(s.movie_id)) insertRow("series", { movie_id: here.get(s.movie_id), user_id: userId, seasons: s.seasons }, ["movie_id"]);
    for (const e of episodes) {
      const movie = here.get(e.movie_id);
      if (!movie || !one("SELECT 1 FROM series WHERE movie_id = ?", movie)) continue;
      const row = Object.fromEntries(EPISODE.map((c) => [c, e[c] ?? null]));
      episodeIds.set(e.id, insertRow("episodes", { ...row, movie_id: movie, user_id: userId }, ["movie_id", "season", "number"]).id);
    }
    for (const v of log) {
      const movie = here.get(v.movie_id), episode = v.episode_id == null ? null : episodeIds.get(v.episode_id);
      if (!movie || episode === undefined) continue;
      const row = Object.fromEntries(VIEWING.map((c) => [c, v[c] ?? null]));
      insertRow("watch_log", { ...row, movie_id: movie, episode_id: episode, user_id: userId, state: v.state ?? (v.finished_on ? "completed" : "watching"), created_at: v.created_at, updated_at: v.updated_at });
    }
  };

  /** The account accepted these values. */
  const pushed = ({ id, cloudId, changes, removed }) => together(() => {
    if (removed) { run("DELETE FROM removed WHERE cloud_id = ?", removed); return; }
    const film = one("SELECT cloud_row FROM movies WHERE id = ?", id);
    if (!film) {
      // Deleted here while it was on its way
      run("INSERT OR IGNORE INTO removed SELECT ?, value ->> 'id' FROM meta WHERE key = 'profile'", cloudId);
      return;
    }
    const agreed = { ...(film.cloud_row ? JSON.parse(film.cloud_row) : snapshot({})) };
    for (const c of FILM) if (c in changes) agreed[c] = cloudValue(changes, c);
    run("UPDATE movies SET cloud_id = ?, cloud_row = ? WHERE id = ?", cloudId, JSON.stringify(agreed), id);
  });

  return {
    ask,
    pull,
    pushed,
    profile,
    openProfile,
    closeProfile: () => { run("DELETE FROM meta WHERE key = 'profile'"); return profile(); },
    recovered: () => { const was = recovered; recovered = null; return was; },
    summary: () => {
      const user = meta("profile")?.id ?? LOCAL;
      return {
        file,
        films: one("SELECT count(*) AS n FROM movies WHERE user_id = ?", user).n,
        viewings: one("SELECT count(*) AS n FROM watch_log WHERE user_id = ? AND state = 'completed'", user).n,
        backup: backupList()[0]?.slice(8, 18) ?? null,
      };
    },
    saveCopy,
    /** Replaces everything with a copy saved earlier. The current library is kept in the backups. */
    restore: (source) => {
      if (!healthy(source)) return false;
      fs.mkdirSync(backups, { recursive: true });
      const before = path.join(backups, `before-restore-${Date.now()}.db`), draft = `${file}.part`;
      saveCopy(before);
      fs.copyFileSync(source, draft);
      disconnect();
      withoutJournal();
      fs.renameSync(draft, file);
      connect();
      // Films are matched with the account anew, so the restored values win.
      together(() => { run("UPDATE movies SET cloud_id = NULL, cloud_row = NULL"); run("DELETE FROM removed"); });
      return true;
    },
    close: disconnect,
  };
};
