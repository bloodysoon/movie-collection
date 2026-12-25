import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { CaretLeft, Check, Heart, MagnifyingGlass, Plus, PencilSimple, Shuffle, Star } from "@phosphor-icons/react";
import { getMovieDetails, mapOMDBToMovieFormData, searchMovies, type OMDBMovie } from "@/lib/omdb";
import { useWatchLog } from "@/timeline";
import type { MovieFormData } from "@/types/movie";
import { Segmented, Spinner } from "~/components/controls";
import { Poster } from "~/components/Poster";
import { cx, known, plural, splitList } from "~/lib/util";

import { scoreOf, useLibrary } from "~/state/library";
import { go } from "~/state/nav";
import { editor, spotlight, toast } from "~/state/ui";

type ListName = "watchlist" | "watching" | "watched";
interface Item { key: string; section: string; run: () => void; node: ReactNode; disabled?: boolean }

const close = () => spotlight.set({ open: false });

/** One field for everything: jump to a film you have, or add one you don't. */
export function Spotlight() {
  const { open, imdbId, query } = spotlight.use();
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && close()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="scrim scrim-light" />
        <Dialog.Popup className="spotlight" aria-label="Search and add movies">
          <Content initialId={imdbId} initialQuery={query} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Content({ initialId, initialQuery }: { initialId?: string; initialQuery?: string }) {
  const { movies } = useLibrary();
  const [query, setQuery] = useState(initialQuery ?? "");
  const [results, setResults] = useState<OMDBMovie[]>([]);
  const [state, setState] = useState<"idle" | "searching" | "done" | "failed">("idle");
  const [selected, setSelected] = useState(0);
  const [draft, setDraft] = useState<MovieFormData | null>(null);
  const [opening, setOpening] = useState<string | null>(initialId ?? null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const text = query.trim();

  const owned = useMemo(() => new Map(movies.filter((m) => m.imdb_id).map((m) => [m.imdb_id!, m])), [movies]);

  useEffect(() => {
    setSelected(0);
    if (text.length < 2) { setResults([]); setState("idle"); return; }
    let stale = false;
    setState("searching");
    const timer = setTimeout(async () => {
      try {
        const found = await searchMovies(text);
        if (stale) return;
        // OMDb repeats some entries
        setResults(found.filter((m, i) => found.findIndex((o) => o.imdbID === m.imdbID) === i));
        setState("done");
      } catch (error) {
        console.error("OMDb search failed:", error);
        if (!stale) { setResults([]); setState("failed"); }
      }
    }, 280);
    return () => { stale = true; clearTimeout(timer); };
  }, [text]);

  const preview = async (id: string) => {
    setOpening(id);
    try {
      const details = await getMovieDetails(id);
      setDraft({ ...mapOMDBToMovieFormData(details), status: "watchlist", is_favorite: false, notes: "" });
    } catch (error) {
      console.error("OMDb details failed:", error);
      toast("Couldn’t load that movie. Try again.", "error");
    }
    setOpening(null);
  };

  const started = useRef(false);
  useEffect(() => {
    if (!initialId || started.current) return;
    started.current = true;
    void preview(initialId);
  }, [initialId]);

  const items = useMemo<Item[]>(() => {
    const manual: Item = {
      key: "manual", section: text ? "" : "Suggestions",
      run: () => { close(); editor.set({ open: true, title: text }); },
      node: <><span className="spot-glyph"><PencilSimple /></span><span className="spot-main"><b>{text ? `Add “${text}” manually` : "Add a movie manually"}</b></span></>,
    };
    if (!text) {
      const waiting = movies.filter((m) => m.status === "watchlist");
      return [
        ...(waiting.length > 1 ? [{
          key: "shuffle", section: "Suggestions",
          run: () => { const pick = waiting[Math.floor(Math.random() * waiting.length)]; close(); go({ page: "movie", id: pick.id }); },
          node: <><span className="spot-glyph"><Shuffle /></span><span className="spot-main"><b>Pick something from my Watchlist</b></span></>,
        }] : []),
        manual,
      ];
    }
    const needle = text.toLowerCase();
    const mine = movies
      .filter((m) => `${m.title} ${m.director ?? ""} ${m.actors ?? ""}`.toLowerCase().includes(needle))
      .sort((a, b) => Number(b.title.toLowerCase().startsWith(needle)) - Number(a.title.toLowerCase().startsWith(needle)))
      .slice(0, 4);
    const shown = new Set(mine.map((m) => m.imdb_id));
    return [
      ...mine.map((movie): Item => {
        const score = scoreOf(movie);
        return {
          key: `m${movie.id}`, section: "In Your Collection",
          run: () => { close(); go({ page: "movie", id: movie.id }); },
          node: (
            <>
              <Poster src={movie.poster} title={movie.title} width={36} eager />
              <span className="spot-main"><b>{movie.title}</b><small>{[movie.year, splitList(movie.genre)[0]].filter(Boolean).join(" · ")}</small></span>
              {score !== null && <span className="score"><Star weight="fill" />{score.toFixed(1)}</span>}
            </>
          ),
        };
      }),
      ...results.filter((m) => !shown.has(m.imdbID)).map((movie): Item => {
        const have = owned.get(movie.imdbID);
        return {
          key: movie.imdbID, section: "Add from IMDb",
          run: () => { if (have) { close(); go({ page: "movie", id: have.id }); } else void preview(movie.imdbID); },
          node: (
            <>
              <Poster src={movie.Poster} title={movie.Title} width={36} eager />
              <span className="spot-main"><b>{movie.Title}</b><small>{[movie.Year, movie.Type === "series" && "Series"].filter(Boolean).join(" · ")}</small></span>
              <span className="spot-end">{opening === movie.imdbID ? <Spinner /> : have ? <><Check weight="bold" />Added</> : <Plus weight="bold" />}</span>
            </>
          ),
        };
      }),
      ...(state === "done" || state === "failed" ? [manual] : []),
    ];
  }, [text, movies, results, owned, opening, state]);

  const active = Math.min(selected, items.length - 1);

  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step && items.length) {
      event.preventDefault();
      const next = (active + step + items.length) % items.length;
      setSelected(next);
      list.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" });
    }
    if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); items[active]?.run(); }
  };

  if (initialId && !draft && opening) return <div className="spot-loading"><Spinner /></div>;
  if (draft) return <Draft draft={draft} onChange={setDraft} onBack={initialId ? close : () => { setDraft(null); requestAnimationFrame(() => input.current?.focus()); }} />;

  return (
    <>
      <div className="spot-field">
        <MagnifyingGlass weight="bold" />
        <input
          ref={input}
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search or add a film or series"
          role="combobox"
          aria-expanded="true"
          aria-controls="spot-list"
          aria-activedescendant={items[active] ? `spot-${items[active].key}` : undefined}
          aria-label="Search or add a film or series"
        />
        {state === "searching" && <Spinner />}
      </div>
      <div className="spot-list" id="spot-list" role="listbox" ref={list} aria-label="Results">
        {state === "failed" && <p className="spot-note" role="alert">Couldn’t reach IMDb search. Check your connection.</p>}
        {state === "done" && results.length === 0 && <p className="spot-note">No matches on IMDb.</p>}
        {items.map((item, index) => (
          <div key={item.key}>
            {item.section && item.section !== items[index - 1]?.section && <p className="spot-section">{item.section}</p>}
            <button
              type="button"
              role="option"
              tabIndex={-1}
              id={`spot-${item.key}`}
              data-index={index}
              aria-selected={index === active}
              className="spot-item"
              onPointerMove={() => index !== active && setSelected(index)}
              onClick={item.run}
            >
              {item.node}
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

function Draft({ draft, onChange, onBack }: { draft: MovieFormData; onChange: (draft: MovieFormData) => void; onBack: () => void }) {
  const { movies, add } = useLibrary();
  const { start, registerSeries } = useWatchLog();
  const [list, setListName] = useState<ListName>(draft.status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const have = movies.find((m) => m.imdb_id && m.imdb_id === draft.imdb_id);

  const save = async () => {
    if (saving) return;
    if (have) { close(); go({ page: "movie", id: have.id }); return; }
    setSaving(true);
    const { movie, error: failure } = await add(draft, list === "watching" ? `${draft.title.trim()} added. Now watching` : undefined);
    setSaving(false);
    if (movie) {
      close();
      if (draft.seasons) await registerSeries(movie, draft.seasons);
      if (list === "watching") void start(movie);
    }
    else setError(failure ?? "");
  };

  return (
    <div className="draft">
      <button type="button" className="round-button draft-back" aria-label="Back" onClick={onBack}><CaretLeft weight="bold" /></button>
      <div className="draft-top">
        <Poster src={draft.poster} title={draft.title} width={150} eager />
        <div className="draft-info">
          <h2>{draft.title}</h2>
          <p className="meta">
            {[draft.year, draft.seasons ? plural(draft.seasons, "season") : null, known(draft.runtime), splitList(draft.genre).slice(0, 2).join(", ")].filter(Boolean).map((part) => <span key={String(part)}>{part}</span>)}
            {known(draft.imdb_rating) && <span className="score"><Star weight="fill" />{draft.imdb_rating}</span>}
          </p>
          {known(draft.plot) && <p className="draft-plot">{draft.plot}</p>}
          {known(draft.director) && <p className="draft-credit"><span>Director</span>{draft.director}</p>}
          {known(draft.actors) && <p className="draft-credit"><span>Cast</span>{draft.actors}</p>}
        </div>
      </div>
      {!have && (
        <textarea className="input" rows={2} placeholder="Notes" aria-label="Notes" value={draft.notes ?? ""}
          onChange={(e) => onChange({ ...draft, notes: e.target.value })} />
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="draft-actions">
        {!have && (
          <>
            <Segmented
              label="Add to"
              value={list}
              options={[{ value: "watchlist", label: "Watchlist" }, { value: "watching", label: "Watching" }, { value: "watched", label: "Watched" }]}
              onChange={(next) => { setListName(next); onChange({ ...draft, status: next === "watched" ? "watched" : "watchlist" }); }}
            />
            <button type="button" className={cx("round-button", draft.is_favorite && "is-favorite")} aria-pressed={draft.is_favorite}
              aria-label="Favorite" onClick={() => onChange({ ...draft, is_favorite: !draft.is_favorite })}>
              <Heart weight={draft.is_favorite ? "fill" : "bold"} />
            </button>
          </>
        )}
        <button type="button" autoFocus className="button button-primary draft-add" disabled={saving} onClick={() => void save()}>
          {saving ? <Spinner /> : !have && <Plus weight="bold" />}{have ? "Show in Collection" : draft.seasons ? "Add Series" : "Add Movie"}
        </button>
      </div>
    </div>
  );
}
