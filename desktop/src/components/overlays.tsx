import { useEffect, useRef, useState } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Menu } from "@base-ui/react/menu";
import {
  ArrowUpRight, BookmarkSimple, CalendarPlus, Check, CheckCircle, Copy, Heart, PauseCircle, PlayCircle, PaperPlaneTilt, PencilSimple,
  ThumbsDown, ThumbsUp, Trash, WarningCircle, XCircle,
} from "@phosphor-icons/react";
import { supabase } from "@/lib/supabase";
import { openLog, useWatchLog } from "@/timeline";
import type { Movie } from "@/types/movie";
import { Avatar, Empty, Sheet, Spinner } from "~/components/controls";
import { cx, imdbUrl, plural } from "~/lib/util";
import { useLibrary } from "~/state/library";
import { back, go, useNavigation } from "~/state/nav";
import { useSocial } from "~/state/social";
import { confirm, confirmation, editor, movieMenu, recommend, share, toast, toasts } from "~/state/ui";

/* ── Movie menu ──────────────────────────────────────────────── */

export function useDeleteMovie() {
  const { remove } = useLibrary();
  const { movie: open } = useNavigation();
  const { viewings } = useWatchLog();
  return async (movie: Movie) => {
    const logged = viewings.filter((v) => v.movie.id === movie.id && v.entryId !== undefined).length;
    const ok = await confirm({
      title: `Delete “${movie.title}”?`,
      body: `It will be removed from your collection along with your rating and notes${logged ? `, and ${logged === 1 ? "its viewing" : `its ${logged} viewings`} from your timeline` : ""}. You can’t undo this.`,
      action: "Delete",
    });
    if (ok && (await remove(movie)) && open?.route.id === movie.id) back();
  };
}

export function MovieMenu() {
  const target = movieMenu.use();
  const { movies, update } = useLibrary();
  const { statusOf, seasonsOf, start, complete, watched, pause, plan } = useWatchLog();
  const deleteMovie = useDeleteMovie();
  // Keep the last target so the menu has content while it fades out.
  const last = useRef(target);
  if (target) last.current = target;
  const movie = movies.find((m) => m.id === last.current?.id);
  const anchor = last.current?.anchor;
  if (!movie || !anchor) return null;

  const imdb = imdbUrl(movie.imdb_id);
  const status = statusOf(movie), on = status === "watching" || status === "rewatching", series = seasonsOf(movie.id) !== null;
  const opinion = (value: boolean) => () => void update(movie.id, { liked: movie.liked === value ? null : value });

  return (
    <Menu.Root open={target !== null} onOpenChange={(open) => !open && movieMenu.set(null)}>
      <Menu.Portal>
        <Menu.Positioner
          className="popup-layer"
          side="bottom"
          align={anchor.align}
          anchor={{ getBoundingClientRect: () => DOMRect.fromRect({ x: anchor.x, y: anchor.y, width: 0, height: 0 }) }}
        >
          <Menu.Popup className="menu" aria-label={`Actions for ${movie.title}`}>
            {on
              ? <Menu.Item className="menu-item" onClick={() => void complete(movie)}><CheckCircle />{series ? "Episode Completed" : "Completed"}</Menu.Item>
              : <Menu.Item className="menu-item" onClick={() => void start(movie)}><PlayCircle />{status === "completed" ? "Watch Again" : status === "on_hold" ? "Continue Watching" : "Start Watching"}</Menu.Item>}
            {!on && !series && <Menu.Item className="menu-item" onClick={() => void watched(movie)}><CheckCircle />{status === "completed" ? "Watched Again Today" : "Watched"}</Menu.Item>}
            <Menu.Item className="menu-item" onClick={() => openLog({ movie })}><CalendarPlus />Log a Viewing…</Menu.Item>
            {status !== "planned" && <Menu.Item className="menu-item" onClick={() => void plan(movie)}><BookmarkSimple />Back to Watchlist</Menu.Item>}
            {status !== "completed" && status !== "on_hold" && <Menu.Item className="menu-item" onClick={() => void pause(movie, "on_hold")}><PauseCircle />Put on Hold</Menu.Item>}
            {status !== "completed" && status !== "dropped" && <Menu.Item className="menu-item" onClick={() => void pause(movie, "dropped")}><XCircle />Drop</Menu.Item>}
            <Menu.Separator className="menu-separator" />
            <Menu.Item className="menu-item" onClick={() => void update(movie.id, { is_favorite: !movie.is_favorite })}>
              <Heart weight={movie.is_favorite ? "fill" : "regular"} />{movie.is_favorite ? "Remove from Favorites" : "Add to Favorites"}
            </Menu.Item>
            {movie.status === "watched" && (
              <>
                <Menu.Item className="menu-item" onClick={opinion(true)}>
                  <ThumbsUp weight={movie.liked === true ? "fill" : "regular"} />Like{movie.liked === true && <Check className="menu-end" weight="bold" />}
                </Menu.Item>
                <Menu.Item className="menu-item" onClick={opinion(false)}>
                  <ThumbsDown weight={movie.liked === false ? "fill" : "regular"} />Dislike{movie.liked === false && <Check className="menu-end" weight="bold" />}
                </Menu.Item>
              </>
            )}
            <Menu.Separator className="menu-separator" />
            <Menu.Item className="menu-item" onClick={() => recommend.set(movie)}><PaperPlaneTilt />Recommend to a Friend…</Menu.Item>
            <Menu.Item className="menu-item" onClick={() => editor.set({ open: true, movie })}><PencilSimple />Edit Details…</Menu.Item>
            {imdb && <Menu.Item className="menu-item" onClick={() => window.open(imdb)}><ArrowUpRight />Open on IMDb</Menu.Item>}
            <Menu.Separator className="menu-separator" />
            <Menu.Item className="menu-item is-danger" onClick={() => void deleteMovie(movie)}><Trash />Delete…</Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

/* ── Confirmation ────────────────────────────────────────────── */

export function Confirm() {
  const request = confirmation.use();
  const last = useRef(request);
  if (request) last.current = request;
  const shown = last.current;
  const answer = (ok: boolean) => { request?.resolve(ok); confirmation.set(null); };

  return (
    <AlertDialog.Root open={request !== null} onOpenChange={(open) => !open && answer(false)}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="scrim" />
        <AlertDialog.Popup className="sheet alert">
          <AlertDialog.Title className="alert-title">{shown?.title}</AlertDialog.Title>
          <AlertDialog.Description className="alert-body">{shown?.body}</AlertDialog.Description>
          <div className="alert-actions">
            <AlertDialog.Close className="button button-quiet">Cancel</AlertDialog.Close>
            <button type="button" className="button button-danger" onClick={() => answer(true)}>{shown?.action}</button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

/* ── Toasts ──────────────────────────────────────────────────── */

export function Toasts() {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.use().map((t) => (
        <div key={t.id} className={cx("toast", t.leaving && "is-leaving", t.tone === "error" && "is-error")}>
          {t.tone === "error" ? <WarningCircle weight="fill" /> : <CheckCircle weight="fill" />}
          {t.text}
        </div>
      ))}
    </div>
  );
}

/* ── Share collection ────────────────────────────────────────── */

const LISTS = [["favorites", "Favorites"], ["watched", "Watched"], ["watchlist", "Watchlist"]] as const;

export function ShareSheet() {
  const open = share.use();
  const { userId, profile } = useSocial();
  const [token, setToken] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [lists, setLists] = useState<string[]>(LISTS.map(([key]) => key));
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    setFailed(false);
    if (profile?.share_token) { setToken(profile.share_token); return; }
    void supabase.from("user_profiles").select("share_token").eq("user_id", userId).single().then(({ data }) => {
      setToken(data?.share_token ?? null);
      setFailed(!data?.share_token);
    });
  }, [open, userId, profile?.share_token]);

  const filter = lists.length === LISTS.length ? "" : `?lists=${lists.join(",")}`;
  const link = token ? `${process.env.NEXT_PUBLIC_APP_URL}/share/${token}${filter}` : "";

  const copy = async () => {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Sheet
      open={open}
      onClose={() => share.set(false)}
      title="Share Collection"
      description="Anyone with the link can view these lists on the web. They can’t change anything."
    >
      {failed ? <p className="field-error" role="alert">Couldn’t load your share link. Close this and try again.</p>
        : !token ? <div className="center"><Spinner /></div> : (
        <>
          <div className="rows">
            {LISTS.map(([key, label]) => {
              const on = lists.includes(key);
              return (
                <label key={key} className="row row-toggle">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="switch"
                    checked={on}
                    disabled={on && lists.length === 1}
                    onChange={() => { setCopied(false); setLists(on ? lists.filter((l) => l !== key) : LISTS.map(([k]) => k as string).filter((k) => k === key || lists.includes(k))); }}
                  />
                </label>
              );
            })}
          </div>
          <div className="copy-link">
            <input readOnly value={link} aria-label="Share link" onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="button button-primary" onClick={() => void copy()}>
              {copied ? <Check weight="bold" /> : <Copy weight="bold" />}{copied ? "Copied" : "Copy Link"}
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}

/* ── Recommend to friends ────────────────────────────────────── */

export function RecommendSheet() {
  const movie = recommend.use();
  const last = useRef(movie);
  if (movie) last.current = movie;
  const { userId, friends, reload } = useSocial();
  const people = friends.filter((f) => f.nickname);
  const [chosen, setChosen] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { if (movie) { setChosen([]); setMessage(""); setError(""); } }, [movie]);

  const send = async () => {
    if (!movie || chosen.length === 0 || sending) return;
    setSending(true);
    setError("");
    const { error: failure } = await supabase.from("movie_recommendations").insert(chosen.map((to_user_id) => ({
      from_user_id: userId,
      to_user_id,
      movie_title: movie.title,
      movie_year: movie.year ?? null,
      movie_poster: movie.poster ?? null,
      movie_imdb_id: movie.imdb_id ?? null,
      movie_genre: movie.genre ?? null,
      movie_imdb_rating: movie.imdb_rating ?? null,
      message: message.trim() || null,
    })));
    setSending(false);
    if (failure) { setError("Couldn’t send your recommendation. Try again."); return; }
    toast(`${movie.title} sent to ${plural(chosen.length, "friend")}`);
    recommend.set(null);
    void reload();
  };

  return (
    <Sheet
      open={movie !== null}
      onClose={() => recommend.set(null)}
      title="Recommend to a Friend"
      description={last.current?.title}
      footer={people.length > 0 && (
        <button type="button" className="button button-primary button-wide" disabled={chosen.length === 0 || sending} onClick={() => void send()}>
          {sending ? <Spinner /> : <PaperPlaneTilt weight="fill" />}
          {chosen.length > 1 ? `Send to ${chosen.length} Friends` : "Send"}
        </button>
      )}
    >
      {people.length === 0 ? (
        <Empty icon={<PaperPlaneTilt />} title="No friends yet" action={
          <button type="button" className="button button-quiet" onClick={() => { recommend.set(null); go({ page: "friends", tab: "find" }); }}>Find Friends</button>
        }>Add a friend first, then you can send them films.</Empty>
      ) : (
        <>
          <div className="rows rows-scroll">
            {people.map((person) => {
              const on = chosen.includes(person.userId);
              return (
                <button key={person.userId} type="button" className="row" aria-pressed={on}
                  onClick={() => setChosen(on ? chosen.filter((id) => id !== person.userId) : [...chosen, person.userId])}>
                  <Avatar name={person.nickname} size={32} />
                  <span className="row-main">{person.nickname}</span>
                  <CheckCircle className={cx("row-check", on && "is-on")} weight={on ? "fill" : "regular"} />
                </button>
              );
            })}
          </div>
          <textarea className="input" rows={2} maxLength={280} value={message} aria-label="Message"
            placeholder="Add a message" onChange={(e) => setMessage(e.target.value)} />
          {error && <p className="field-error" role="alert">{error}</p>}
        </>
      )}
    </Sheet>
  );
}
