"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getMovieDetails, mapOMDBToMovieFormData, searchMovies, type OMDBMovie } from "@/lib/omdb";
import type { Movie } from "@/types/movie";
import { addDays, clock, dayOf, formatDay, minutesOfDay, today } from "./dates";
import { inARow, runs, runtimeOf, toItems } from "./history";
import { Icon } from "./icons";
import { asNew, isNew, useWatchLog, type ViewingForm } from "./log";
import { closeLog, logSheet, openLog, type LogRequest } from "./sheets";
import { STATUS_NAMES, type Episode, type Viewing } from "./types";
import { cx, Dialog, Poster, RatingPicker, Select } from "./ui";

/** Add a viewing, or change one. */
export function LogSheet() {
  const { open, n, request } = logSheet.use();
  return (
    <Dialog open={open} onClose={closeLog} className="is-form" label={request.group ? "Edit episodes" : request.viewing ? "Edit viewing" : "Log a viewing"}>
      {n > 0 && <Content key={n} request={request} />}
    </Dialog>
  );
}

function Content({ request }: { request: LogRequest }) {
  const { movies } = useWatchLog();
  const [picked, setPicked] = useState<Movie | null>(null);
  const chosen = request.movie ?? picked, movie = chosen && (movies.find((m) => (isNew(chosen) ? !!m.imdb_id && m.imdb_id === chosen.imdb_id : m.id === chosen.id)) ?? chosen);
  if (movie && request.group) return <Group movie={movie} group={request.group} moved={request.moved} />;
  return movie ? <Details movie={movie} request={request} onBack={request.movie ? undefined : () => setPicked(null)} /> : <Picker day={request.day} onPick={setPicked} />;
}

/* ── Which film or series ── */

const RANK = { watching: 0, rewatching: 0, on_hold: 1, planned: 2, dropped: 3, completed: 3 };

const answers = new Map<string, OMDBMovie[]>();
/** The same words are asked for once: IMDb answers a limited number of questions a day. */
async function lookUp(query: string) {
  const have = answers.get(query);
  if (have) return have;
  const list = await searchMovies(query);
  answers.set(query, list);
  return list;
}

/** What IMDb knows by this name, a moment after you stop typing. */
function useImdb(query: string) {
  const [result, setResult] = useState<{ query: string; list: OMDBMovie[] | null }>({ query: "", list: [] });
  const asked = query.length >= 3;
  useEffect(() => {
    if (!asked) return;
    let gone = false;
    const timer = setTimeout(() => {
      lookUp(query).then((list) => { if (!gone) setResult({ query, list }); }, (error) => { console.error("IMDb search failed:", error); if (!gone) setResult({ query, list: null }); });
    }, 450);
    return () => { gone = true; clearTimeout(timer); };
  }, [asked, query]);
  const done = result.query === query;
  return { asked, searching: asked && !done, failed: asked && done && !result.list, list: asked && done ? result.list ?? [] : [] };
}

function Picker({ day, onPick }: { day?: string; onPick: (movie: Movie) => void }) {
  const { movies, statusOf, seasonsOf, watched, addTitle, adopt } = useWatchLog();
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(""), [error, setError] = useState("");
  const needle = search.trim().toLowerCase();
  const found = useMemo(() => movies.filter((m) => !needle || `${m.title} ${m.director ?? ""}`.toLowerCase().includes(needle))
    .sort((a, b) => RANK[statusOf(a)] - RANK[statusOf(b)] || b.created_at.localeCompare(a.created_at)).slice(0, 40), [movies, needle, statusOf]);
  const imdb = useImdb(needle), mine = useMemo(() => new Set(movies.map((m) => m.imdb_id)), [movies]);
  const others = imdb.list.filter((m) => !mine.has(m.imdbID));

  const take = async (item: OMDBMovie, watchedToday = false) => {
    if (busy) return;
    setBusy(item.imdbID); setError("");
    try {
      const data = mapOMDBToMovieFormData(await getMovieDetails(item.imdbID));
      // A film joins the collection when you save; a series has to be there before its episodes can be listed
      const movie = data.seasons || watchedToday ? await adopt(data) : asNew(data);
      if (movie && watchedToday) { closeLog(); void watched(movie); } else if (movie) onPick(movie);
    } catch (reason) {
      console.error("Could not load the title:", reason);
      setError(`${item.Title} didn’t load. Check your connection and try again.`);
    }
    setBusy("");
  };
  return (
    <>
      <h2>What did you watch{day ? ` ${formatDay(day) === "Yesterday" ? "yesterday" : `on ${formatDay(day)}`}` : ""}?</h2>
      <label className="ct-find is-wide"><Icon name="search" />
        <input autoFocus type="search" value={search} placeholder="Any film or series" aria-label="Search any film or series" onChange={(e) => { setSearch(e.target.value); setError(""); }}
          onKeyDown={(e) => { if (e.key !== "Enter") return; e.preventDefault(); if (found[0]) onPick(found[0]); else if (others[0]) void take(others[0]); }} />
      </label>
      <ul className="ct-list ct-picks">
        {found.map((movie) => {
          const status = statusOf(movie), seasons = seasonsOf(movie.id);
          return (
            <li key={movie.id}>
              <button type="button" className="ct-row" onClick={() => onPick(movie)}>
                <Poster src={movie.poster} title={movie.title} width={34} />
                <span className="ct-row-main"><b>{movie.title}</b><small>{[movie.year, seasons && "Series", status !== "planned" && STATUS_NAMES[status]].filter(Boolean).join(" · ")}</small></span>
              </button>
              {day ? null : seasons === null
                ? <button type="button" className="ct-btn" aria-label={`Watched today: ${movie.title}`} onClick={() => { closeLog(); void watched(movie); }}><Icon name="check" />Watched today</button>
                : <button type="button" className="ct-btn" onClick={() => onPick(movie)}>Choose episodes</button>}
            </li>
          );
        })}
        {others.length > 0 && <li className="ct-from"><h3>Not in your collection</h3></li>}
        {others.map((item) => {
          const series = item.Type === "series";
          return (
            <li key={item.imdbID} aria-busy={busy === item.imdbID}>
              <button type="button" className="ct-row" disabled={!!busy} onClick={() => void take(item)}>
                <Poster src={item.Poster} title={item.Title} width={34} />
                <span className="ct-row-main"><b>{item.Title}</b><small>{[item.Year, series && "Series"].filter(Boolean).join(" · ")}</small></span>
              </button>
              {(series || !day) && (
                <button type="button" className="ct-btn" disabled={!!busy} aria-label={series ? `Add series: ${item.Title}` : `Watched today: ${item.Title}`} onClick={() => void take(item, !series)}>
                  <Icon name={series ? "plus" : "check"} />{busy === item.imdbID ? "Adding…" : series ? "Add series" : "Watched today"}
                </button>
              )}
            </li>
          );
        })}
        {imdb.searching && <li className="ct-from"><p role="status">Searching IMDb…</p></li>}
        {imdb.failed && <li className="ct-from"><p className="ct-error" role="alert">IMDb didn’t answer. Your own collection is still searched.</p></li>}
        {!imdb.searching && !imdb.failed && !found.length && !others.length && <li className="ct-from"><p>{imdb.asked ? `Nothing called “${search.trim()}” was found.` : needle ? "Type at least three letters to search IMDb." : "Type a title to find it."}</p></li>}
      </ul>
      {error && <p className="ct-error" role="alert">{error}</p>}
      <button type="button" className="ct-btn" onClick={() => { closeLog(); addTitle(search.trim() || undefined); }}><Icon name="plus" />Add without logging</button>
    </>
  );
}

/* ── When, and how it was ── */

interface When { day: string; start: string; end: string }
const time = (minutes: number | null) => (minutes === null ? "" : clock(minutes));
const endFrom = (start: string, length: number) => (start && length ? clock(minutesOfDay(start)! + length) : "");
/** All running times together. 0 if one is unknown, or if it takes a day or more. */
const total = (lengths: number[]) => { const sum = lengths.reduce((a, b) => a + b, 0); return lengths.every(Boolean) && sum < 1440 ? sum : 0; };
/** How long it took by the clock, if both times were written down. */
const between = (start: number | null, end: number | null) => (start === null || end === null ? 0 : Math.min(end - start, 1439));
const dayProblem = (day: string) => (!day ? "Choose the day you watched it." : day > today() ? "That day hasn’t happened yet." : "");

/** Date and time. The end follows the start until you set it yourself: by the time it took before, or by the running time. */
function WhenFields({ value, running, took, follows, onChange }: { value: When; running: number; took: number; follows: boolean; onChange: (changes: Partial<When>, own?: boolean) => void }) {
  const now = today(), yesterday = addDays(now, -1), past = value.start && value.end && value.end < value.start;
  return (
    <>
      <div className="ct-field">
        <label htmlFor="ct-day">Date</label>
        <div className="ct-inline">
          <input id="ct-day" className="ct-input" type="date" max={now} value={value.day} onChange={(e) => onChange({ day: e.target.value })} />
          <button type="button" className="ct-btn" aria-pressed={value.day === now} onClick={() => onChange({ day: now })}>Today</button>
          <button type="button" className="ct-btn" aria-pressed={value.day === yesterday} onClick={() => onChange({ day: yesterday })}>Yesterday</button>
        </div>
      </div>
      <div className="ct-field">
        <label htmlFor="ct-start">Time</label>
        <div className="ct-inline">
          <input id="ct-start" className="ct-input" type="time" aria-label="Started at" value={value.start} onChange={(e) => onChange({ start: e.target.value, ...(follows && { end: endFrom(e.target.value, took || running) }) })} />
          <span>to</span>
          <input className="ct-input" type="time" aria-label="Finished at" value={value.end} onChange={(e) => onChange({ end: e.target.value }, true)} />
          <small>{[follows && value.end && value.end === endFrom(value.start, running) && "From the running time", past && "ends the next day"].filter(Boolean).join(", ").replace(/^e/, "E") || "Leave empty if you don’t remember"}</small>
        </div>
      </div>
    </>
  );
}

/** Date and time of all episodes seen in one go. Their ratings and notes stay as they are. */
function Group({ movie, group, moved }: { movie: Movie; group: Viewing[]; moved?: When }) {
  const { retime } = useWatchLog();
  const list = useMemo(() => (group.every((v) => v.start !== null) ? group : [...group].sort((a, b) => a.episode!.number - b.episode!.number)), [group]);
  const lengths = list.map((v) => v.minutes), numbers = list.map((v) => v.episode!.number);
  const [before] = useState(() => { const { d, start, end } = toItems(group)[0]; return { day: dayOf(d), start: time(start), end: time(end), took: between(start, end) }; });
  const [when, setWhen] = useState<When>(moved ?? { day: before.day, start: before.start, end: before.end });
  const [follows, setFollows] = useState(!when.end || when.end === endFrom(when.start, before.took || total(lengths)));
  const [error, setError] = useState(moved ? "That didn’t save. Try again." : "");
  const same = when.start === before.start && when.end === before.end;
  const plan = !same && when.start && when.end && when.day ? inARow(when.day, when.start, when.end, lengths) : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problem = dayProblem(when.day);
    if (problem) { setError(problem); return; }
    closeLog();
    if (same && when.day === before.day) return;
    void retime(list, when.day, same ? null : when).then((ok) => { if (!ok && !logSheet.get().open) openLog({ movie, group, moved: when }); });
  };
  return (
    <form className="ct-form" noValidate onSubmit={submit}>
      <header>
        <Poster src={movie.poster} title={movie.title} width={76} />
        <div>
          <h2>Edit {list.length} episodes</h2>
          <p>{movie.title} · Season {list[0].episode!.season}, episodes {runs([...numbers].sort((a, b) => a - b))}</p>
        </div>
      </header>
      <WhenFields value={when} running={total(lengths)} took={before.took} follows={follows} onChange={(changes, own) => { if (own) setFollows(false); setWhen((w) => ({ ...w, ...changes })); setError(""); }} />
      {plan && (
        <div className="ct-field">
          <span>Episodes</span>
          <ol className="ct-plan">{plan.map((p, i) => <li key={list[i].key}><b>{numbers[i]}</b>{p.started_at}</li>)}</ol>
        </div>
      )}
      {error && <p className="ct-error" role="alert">{error}</p>}
      <footer><button type="submit" className="ct-btn is-main">Save</button></footer>
    </form>
  );
}

function Details({ movie, request, onBack }: { movie: Movie; request: LogRequest; onBack?: () => void }) {
  const { viewing, draft } = request;
  const { save, seasonsOf, statusOf, viewings, active, synced, needsUpdate } = useWatchLog();
  const now = today(), seasons = seasonsOf(movie.id), open = viewing ? undefined : active.find((a) => a.movie.id === movie.id);
  const running = (list: Episode[]) => total(seasons === null ? [runtimeOf(movie)] : list.map((e) => e.minutes ?? runtimeOf(movie)));
  const took = viewing ? between(viewing.start, viewing.end) : 0;
  const [episodes, setEpisodes] = useState<Episode[]>(draft?.episodes ?? (viewing?.episode ? [viewing.episode] : request.episodes ?? []));
  // Pressing Start today already told when it began.
  const pressed = open?.entry.started_on === now && (request.day ?? now) === now && open.episode?.id === episodes[0]?.id ? time(minutesOfDay(open?.entry.started_at)) : "";
  const [form, setForm] = useState<Omit<ViewingForm, "movie" | "episodes">>(() => draft ?? {
    id: viewing?.entryId, day: viewing ? addDays(viewing.day, Math.floor((viewing.start ?? 0) / 1440)) : request.day ?? now, start: viewing ? time(viewing.start) : pressed, end: viewing ? time(viewing.end) : endFrom(pressed, running(episodes)), rating: viewing?.rating ?? null, note: viewing?.note ?? "",
    again: viewing?.again ?? false, replacesGuess: viewing !== undefined && viewing.entryId === undefined,
  });
  const [follows, setFollows] = useState(!form.end || form.end === endFrom(form.start, took || running(episodes)));
  const [error, setError] = useState(draft ? "That didn’t save. Try again." : "");
  const set = (changes: Partial<typeof form>) => { setForm((f) => ({ ...f, ...changes })); setError(""); };

  // The log knows about earlier viewings by itself; this is for the ones before it existed.
  const earlier = useMemo(() => viewings.some((v) => v.movie.id === movie.id && v.key !== viewing?.key && (v.episode?.id ?? 0) === (episodes[0]?.id ?? 0) && v.day <= form.day), [viewings, movie.id, viewing?.key, episodes, form.day]);
  const repeat = earlier || (!viewing && statusOf(movie) === "completed" && seasons === null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (seasons !== null && !episodes.length) { setError("Choose at least one episode."); return; }
    const problem = dayProblem(form.day);
    if (problem) { setError(problem); return; }
    const values: ViewingForm = { ...form, movie, episodes: seasons === null ? undefined : episodes, again: form.again && (!repeat || viewing?.again === true) };
    closeLog();
    // Nothing you typed is lost if the server refuses.
    void save(values).then((ok) => { if (!ok && !logSheet.get().open) openLog({ ...request, movie, draft: values }); });
  };

  return (
    <form className="ct-form" noValidate onSubmit={submit}>
      <header>
        <Poster src={movie.poster} title={movie.title} width={76} />
        <div>
          <h2>{viewing ? "Edit viewing" : movie.title}</h2>
          <p>{[viewing && movie.title, movie.year, viewing?.episode ? `Season ${viewing.episode.season}, episode ${viewing.episode.number}` : null].filter(Boolean).join(" · ")}</p>
          {isNew(movie) && <p>Saving adds it to your collection too.</p>}
          {open && !open.episode && <p>In progress. Saving this for today completes it.</p>}
          {onBack && <button type="button" className="ct-link" onClick={onBack}>Choose another title</button>}
        </div>
      </header>

      {seasons !== null && needsUpdate && <p className="ct-error">Episodes need a one-time database update first.</p>}
      {seasons !== null && !viewing && synced && <EpisodePicker movie={movie} seasons={seasons} value={episodes} onChange={(list) => { setEpisodes(list); set(follows ? { end: endFrom(form.start, running(list)) } : {}); }} />}

      <WhenFields value={form} running={running(episodes)} took={took} follows={follows} onChange={(changes, own) => { if (own) setFollows(false); set(changes); }} />
      <div className="ct-field">
        <span>Rating</span>
        <RatingPicker value={form.rating} onChange={(rating) => set({ rating })} />
      </div>
      <div className="ct-field">
        <label htmlFor="ct-note">Note</label>
        <textarea id="ct-note" className="ct-input" rows={2} maxLength={1000} value={form.note} placeholder="A line to remember it by" onChange={(e) => set({ note: e.target.value })} />
      </div>
      {(!repeat || viewing?.again) && (
        <label className="ct-check"><input type="checkbox" checked={form.again} onChange={(e) => set({ again: e.target.checked })} />I had seen it before this</label>
      )}
      {repeat && !viewing && <p className="ct-hint"><Icon name="again" />Counts as watching it again</p>}

      {error && <p className="ct-error" role="alert">{error}</p>}
      <footer>
        <button type="submit" className="ct-btn is-main">{viewing ? "Save" : episodes.length > 1 ? `Add ${episodes.length} episodes` : "Add to timeline"}</button>
      </footer>
    </form>
  );
}

/** Fetches a season when it is first looked at. */
export function useSeason(movie: Movie, season: number, loadSeason: ReturnType<typeof useWatchLog>["loadSeason"]) {
  const [failed, setFailed] = useState<number | null>(null), [attempt, setAttempt] = useState(0);
  const { id, imdb_id } = movie;
  useEffect(() => {
    let gone = false;
    void loadSeason({ id, imdb_id }, season).then((found) => { if (!gone && !found?.length) setFailed(season); });
    return () => { gone = true; };
  }, [id, imdb_id, season, attempt, loadSeason]);
  return { failed: failed === season, retry: () => { setFailed(null); setAttempt((n) => n + 1); } };
}

function EpisodePicker({ movie, seasons, value, onChange }: { movie: Movie; seasons: number; value: Episode[]; onChange: (list: Episode[]) => void }) {
  const { episodesOf, loadSeason, seenEpisodes, active } = useWatchLog();
  const next = active.find((a) => a.movie.id === movie.id)?.episode;
  const [season, setSeason] = useState(() => {
    const seen = episodesOf(movie.id).filter((e) => seenEpisodes.has(e.id)).at(-1);
    return value[0]?.season ?? next?.season ?? seen?.season ?? 1;
  });
  const { failed, retry } = useSeason(movie, season, loadSeason);
  const list = episodesOf(movie.id).filter((e) => e.season === season);

  const on = new Set(value.map((e) => e.id)), now = today(), aired = list.filter((e) => !e.aired_on || e.aired_on <= now);
  const toggle = (episode: Episode, range: boolean) => {
    const anchor = value.at(-1);
    // Shift takes everything in between, as in a list of files
    if (range && anchor && anchor.season === season) {
      const [a, b] = [anchor.number, episode.number].sort((x, y) => x - y);
      onChange([...value.filter((e) => e.number < a || e.number > b || e.season !== season), ...list.filter((e) => e.number >= a && e.number <= b)]);
    } else onChange(on.has(episode.id) ? value.filter((e) => e.id !== episode.id) : [...value.filter((e) => e.season === season), episode]);
  };
  const names = value.length === 1 ? value[0].title : value.length ? `Episodes ${runs(value.map((e) => e.number).sort((a, b) => a - b))}` : "Choose what you watched. Hold Shift to take several.";
  return (
    <div className="ct-field">
      <span>Episodes</span>
      <div>
        <div className="ct-inline">
          <Select label="Season" value={String(season)} options={Array.from({ length: seasons }, (_, i) => [String(i + 1), `Season ${i + 1}`] as const)} onChange={(v) => { setSeason(Number(v)); onChange([]); }} />
          {aired.length > 1 && <button type="button" className="ct-btn" onClick={() => onChange(value.length === aired.length ? [] : aired)}>{value.length === aired.length ? "None" : "Whole season"}</button>}
        </div>
        <div className="ct-episodes">
          {list.map((e) => (
            <button key={e.id} type="button" aria-pressed={on.has(e.id)} disabled={!!e.aired_on && e.aired_on > now} title={[e.title, seenEpisodes.has(e.id) && "seen"].filter(Boolean).join(", ")}
              aria-label={`Episode ${e.number}${e.title ? `, ${e.title}` : ""}${seenEpisodes.has(e.id) ? ", seen" : ""}`} className={cx(seenEpisodes.has(e.id) && "is-seen")} onClick={(event) => toggle(e, event.shiftKey)}>{e.number}</button>
          ))}
          {!list.length && (failed ? <p className="ct-hint">The list of episodes didn’t load. <button type="button" className="ct-link" onClick={retry}>Try again</button></p> : <p className="ct-hint" role="status">Loading episodes…</p>)}
        </div>
        {list.length > 0 && <small className="ct-names">{names}</small>}
      </div>
    </div>
  );
}
