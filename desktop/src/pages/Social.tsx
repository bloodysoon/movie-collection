import { useEffect, useState, type ReactNode } from "react";
import {
  BookmarkSimple, Check, CheckCircle, Copy, DotsThree, Heart, Lock, MagnifyingGlass, PaperPlaneTilt, PencilSimple, Plus,
  Pulse, UserCheck, UserPlus, Users, X,
} from "@phosphor-icons/react";
import { Menu } from "@base-ui/react/menu";
import { supabase } from "@/lib/supabase";
import type { FriendActivity, FriendCodeResult, FriendSearchResult, FriendshipStatus, MovieRecommendation, PublicProfile } from "@/types/social";
import { Avatar, Empty, Field, Segmented, Sheet, Spinner } from "~/components/controls";
import { Poster } from "~/components/Poster";
import { groupByDay, known, plural, relativeTime, splitList } from "~/lib/util";
import { signingIn } from "~/state/account";
import { useLibrary } from "~/state/library";
import { go, useScreenState, type FriendsTab } from "~/state/nav";
import { useSocial } from "~/state/social";
import { ambient, confirm, openSpotlight } from "~/state/ui";

const visitProfile = (nickname: string | null | undefined) => { if (nickname) go({ page: "profile", nickname }); };
const useCalmLight = () => useEffect(() => ambient.set(null), []);

/* ── Shared rows ─────────────────────────────────────────────── */

function PersonRow({ name, detail, children }: { name: string | null; detail?: string | null; children?: ReactNode }) {
  return (
    <div className="row">
      <button type="button" className="row-link" disabled={!name} onClick={() => visitProfile(name)}>
        <Avatar name={name} size={40} />
        <span className="row-main"><b>{name ?? "No nickname yet"}</b>{detail && <small>{detail}</small>}</span>
      </button>
      {children}
    </div>
  );
}

/** Add / Requested / Friends, whichever applies. */
function FriendButton({ userId, status, friendshipId, name, onChange, large }: {
  userId: string; status: FriendshipStatus | null; friendshipId: number | null; name: string; large?: boolean;
  onChange: (status: FriendshipStatus | null) => void;
}) {
  const { request, accept, dissolve, received, sent, friends } = useSocial();
  const [busy, setBusy] = useState(false);
  // The live list knows about requests made a moment ago; the search result does not.
  const live = [...friends, ...sent, ...received].find((p) => p.userId === userId);
  const id = live?.friendship.id ?? friendshipId;
  const incoming = received.some((p) => p.userId === userId);
  const size = large ? "" : " button-small";

  const run = async (work: () => Promise<boolean>, next: FriendshipStatus | null) => {
    setBusy(true);
    if (await work()) onChange(next);
    setBusy(false);
  };

  if (status === "accepted") {
    return (
      <button type="button" className={`button button-quiet${size}`} disabled={busy} onClick={async () => {
        if (id && (await confirm({ title: `Remove ${name} from friends?`, body: "You’ll stop seeing each other’s activity.", action: "Remove" }))) void run(() => dissolve(id), null);
      }}>{busy ? <Spinner /> : <UserCheck weight="fill" className="tone-watched" />}Friends</button>
    );
  }
  if (incoming && id) {
    return <button type="button" className={`button button-primary${size}`} disabled={busy} onClick={() => void run(() => accept(id), "accepted")}>{busy ? <Spinner /> : <Check weight="bold" />}Accept</button>;
  }
  if (status === "pending") {
    return <button type="button" className={`button button-quiet${size}`} disabled={busy || !id} onClick={() => id && void run(() => dissolve(id), null)}>{busy ? <Spinner /> : <X weight="bold" />}Cancel Request</button>;
  }
  return <button type="button" className={`button button-primary${size}`} disabled={busy} onClick={() => void run(() => request(userId), "pending")}>{busy ? <Spinner /> : <UserPlus weight="bold" />}Add Friend</button>;
}

/** Shown on every page here while nobody is signed in. */
export function SignedOut() {
  useCalmLight();
  return (
    <Empty icon={<Users />} title="Friends need an account" action={<button type="button" className="button button-primary" onClick={() => signingIn.set(true)}>Sign In</button>}>
      Your films and timeline work without one. Sign in to see friends, recommendations and your collection on the website.
    </Empty>
  );
}

/* ── People ──────────────────────────────────────────────────── */

export function Friends({ entryKey, tab: initialTab }: { entryKey: number; tab?: FriendsTab }) {
  const { profile, friends, received, sent, loading, accept, dissolve } = useSocial();
  const { movies } = useLibrary();
  const [tab, setTab] = useScreenState<FriendsTab>(entryKey, "tab", initialTab ?? "friends");
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  useCalmLight();

  const copyCode = async () => {
    if (!profile?.friend_code) return;
    await navigator.clipboard.writeText(profile.friend_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  const unfriend = async (id: number, name: string | null) => {
    if (await confirm({ title: `Remove ${name ?? "this person"} from friends?`, body: "You’ll stop seeing each other’s activity.", action: "Remove" })) await dissolve(id);
  };

  return (
    <div className="page narrow">
      <section className="me">
        <Avatar name={profile?.nickname} size={84} />
        <div className="me-text">
          <h1>{profile?.nickname ?? (loading ? " " : "Choose a nickname")}</h1>
          <p>{profile?.bio ?? (loading ? " " : "Friends see your nickname, bio and what you’ve been watching.")}</p>
          <div className="me-actions">
            <button type="button" className="button button-quiet button-small" onClick={() => setEditing(true)} disabled={!profile}><PencilSimple weight="bold" />Edit Profile</button>
            {profile?.friend_code && (
              <button type="button" className="button button-quiet button-small code" onClick={() => void copyCode()} title="Copy your friend code">
                {profile.friend_code}{copied ? <Check weight="bold" /> : <Copy weight="bold" />}
              </button>
            )}
          </div>
        </div>
        <dl className="stats">
          <div><dd>{movies.filter((m) => m.status === "watched").length}</dd><dt>Watched</dt></div>
          <div><dd>{friends.length}</dd><dt>{friends.length === 1 ? "Friend" : "Friends"}</dt></div>
        </dl>
      </section>

      <Segmented label="Show" value={tab} onChange={setTab} options={[
        { value: "friends", label: "Friends" },
        { value: "requests", label: "Requests", badge: received.length },
        { value: "find", label: "Find People" },
      ]} />

      <div className="tab" key={tab}>
        {tab === "friends" && (loading ? <div className="center"><Spinner /></div> : friends.length === 0 ? (
          <Empty icon={<Users />} title="No friends yet" action={<button type="button" className="button button-primary" onClick={() => setTab("find")}><UserPlus weight="bold" />Find People</button>}>
            Add someone to trade recommendations and see what they watch.
          </Empty>
        ) : (
          <div className="rows">
            {friends.map((p) => (
              <PersonRow key={p.friendship.id} name={p.nickname}>
                <Menu.Root>
                  <Menu.Trigger className="round-button" aria-label={`More actions for ${p.nickname ?? "friend"}`}><DotsThree weight="bold" /></Menu.Trigger>
                  <Menu.Portal><Menu.Positioner className="popup-layer" align="end" sideOffset={6}><Menu.Popup className="menu">
                    {p.nickname && <Menu.Item className="menu-item" onClick={() => visitProfile(p.nickname)}><Users />View Profile</Menu.Item>}
                    <Menu.Item className="menu-item is-danger" onClick={() => void unfriend(p.friendship.id, p.nickname)}><X />Remove Friend…</Menu.Item>
                  </Menu.Popup></Menu.Positioner></Menu.Portal>
                </Menu.Root>
              </PersonRow>
            ))}
          </div>
        ))}

        {tab === "requests" && (received.length + sent.length === 0 ? (
          <Empty icon={<UserPlus />} title="No requests">New friend requests will wait here.</Empty>
        ) : (
          <>
            {received.length > 0 && <><h2 className="section">Received</h2><div className="rows">
              {received.map((p) => (
                <PersonRow key={p.friendship.id} name={p.nickname} detail={relativeTime(p.friendship.created_at)}>
                  <button type="button" className="button button-quiet button-small" onClick={() => void dissolve(p.friendship.id)}>Decline</button>
                  <button type="button" className="button button-primary button-small" onClick={() => void accept(p.friendship.id)}>Accept</button>
                </PersonRow>
              ))}
            </div></>}
            {sent.length > 0 && <><h2 className="section">Sent</h2><div className="rows">
              {sent.map((p) => (
                <PersonRow key={p.friendship.id} name={p.nickname} detail={relativeTime(p.friendship.created_at)}>
                  <button type="button" className="button button-quiet button-small" onClick={() => void dissolve(p.friendship.id)}>Cancel Request</button>
                </PersonRow>
              ))}
            </div></>}
          </>
        ))}

        {tab === "find" && <FindPeople />}
      </div>
      {editing && profile && <EditProfile onClose={() => setEditing(false)} />}
    </div>
  );
}

const looksLikeCode = (text: string) => /^FR-?/i.test(text);

/** One field takes a nickname or a friend code. */
function FindPeople() {
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState<Array<FriendSearchResult | FriendCodeResult>>([]);
  const [state, setState] = useState<"idle" | "searching" | "done" | "failed">("idle");
  const text = query.trim();

  useEffect(() => {
    if (text.length < 2) { setPeople([]); setState("idle"); return; }
    let stale = false;
    setState("searching");
    const timer = setTimeout(async () => {
      const [byName, byCode] = await Promise.all([
        supabase.rpc("search_users_by_nickname", { search_query: text }),
        looksLikeCode(text) ? supabase.rpc("get_user_by_friend_code", { p_code: text.toUpperCase() }) : Promise.resolve({ data: [], error: null }),
      ]);
      if (stale) return;
      const found = [...(byCode.data ?? []), ...(byName.data ?? [])] as Array<FriendSearchResult | FriendCodeResult>;
      setPeople(found.filter((p, i) => found.findIndex((o) => o.user_id === p.user_id) === i));
      setState(byName.error && byCode.error ? "failed" : byName.error && found.length === 0 ? "failed" : "done");
    }, 320);
    return () => { stale = true; clearTimeout(timer); };
  }, [text]);

  return (
    <>
      <div className="search-field is-wide">
        <MagnifyingGlass weight="bold" />
        <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nickname or friend code (FR-XXXXXX)" aria-label="Find people" />
        {state === "searching" && <Spinner />}
      </div>
      {people.length > 0 ? (
        <div className="rows">
          {people.map((p) => (
            <PersonRow key={p.user_id} name={p.nickname} detail={plural(Number(p.movie_count), "movie")}>
              <FriendButton userId={p.user_id} status={p.friendship_status} friendshipId={p.friendship_id} name={p.nickname ?? "this person"}
                onChange={(status) => setPeople((list) => list.map((o) => (o.user_id === p.user_id ? { ...o, friendship_status: status } : o)))} />
            </PersonRow>
          ))}
        </div>
      ) : state === "failed" ? <Empty icon={<MagnifyingGlass />} title="Search isn’t working">Check your connection and try again.</Empty>
        : state === "done" ? <Empty icon={<MagnifyingGlass />} title={`No one matches “${text}”`}>Check the spelling, or ask for their friend code.</Empty>
        : <Empty icon={<Users />} title="Find your people">Search by nickname, or paste a friend code.</Empty>}
    </>
  );
}

function EditProfile({ onClose }: { onClose: () => void }) {
  const { profile, saveProfile } = useSocial();
  const [nickname, setNickname] = useState(profile?.nickname ?? "");
  const [bio, setBio] = useState(profile?.bio ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const name = nickname.trim();
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(name)) { setError("Use 3–20 letters, numbers or underscores."); return; }
    setSaving(true);
    const failure = await saveProfile({ nickname: name, bio: bio.trim() || null });
    setSaving(false);
    if (failure) setError(failure);
    else onClose();
  };

  return (
    <Sheet open onClose={onClose} title="Edit Profile" width={400} footer={
      <><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button>
        <button type="submit" form="profile-form" className="button button-primary" disabled={saving}>{saving && <Spinner />}Save</button></>
    }>
      <form id="profile-form" className="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Nickname" error={error} hint="3–20 letters, numbers or underscores">{(id) => <input id={id} className="input" value={nickname} maxLength={20} onChange={(e) => { setNickname(e.target.value); setError(""); }} />}</Field>
        <Field label="Bio">{(id) => <textarea id={id} className="input" rows={3} maxLength={160} value={bio} onChange={(e) => setBio(e.target.value)} />}</Field>
      </form>
    </Sheet>
  );
}

/* ── Activity ────────────────────────────────────────────────── */

const VERBS = {
  added_watched: { verb: "watched", icon: <CheckCircle weight="fill" className="tone-watched" /> },
  added_favorite: { verb: "loved", icon: <Heart weight="fill" className="tone-favorite" /> },
  added_watchlist: { verb: "wants to watch", icon: <BookmarkSimple weight="fill" className="tone-accent" /> },
};

/** Opens a friend's film: yours if you have it, otherwise a preview you can add. */
function useOpenFilm() {
  const { movies } = useLibrary();
  return (imdbId: string | null) => {
    const have = movies.find((m) => imdbId && m.imdb_id === imdbId);
    return {
      have,
      open: have ? () => go({ page: "movie", id: have.id }) : imdbId ? () => openSpotlight(imdbId) : undefined,
    };
  };
}

function Timeline({ items, showNames }: { items: FriendActivity[]; showNames: boolean }) {
  const film = useOpenFilm();
  return groupByDay(items).map((day) => (
    <section key={day.label}>
      <h2 className="section">{day.label}</h2>
      <div className="feed">
        {day.items.map((item) => {
          const { verb, icon } = VERBS[item.activity_type] ?? VERBS.added_watchlist;
          const { open, have } = film(item.movie_imdb_id);
          return (
            <article key={item.id} className="feed-item">
              <button type="button" className="feed-poster" onClick={open} disabled={!open} aria-label={item.movie_title}><Poster src={item.movie_poster} title={item.movie_title} width={96} /></button>
              <div className="feed-text">
                <p className="feed-who">{icon}
                  {showNames
                    ? <span><button type="button" className="link-quiet" onClick={() => visitProfile(item.friend_nickname)}>{item.friend_nickname ?? "Someone"}</button> {verb}</span>
                    : <span className="capital">{verb}</span>}
                </p>
                <button type="button" className="feed-title" onClick={open} disabled={!open}>{item.movie_title}</button>
                <p className="feed-when">{[item.movie_year, relativeTime(item.created_at)].filter(Boolean).join(" · ")}</p>
              </div>
              {!have && open && <button type="button" className="round-button" aria-label={`Add ${item.movie_title}`} title="Add to your collection" onClick={open}><Plus weight="bold" /></button>}
            </article>
          );
        })}
      </div>
    </section>
  ));
}

export function Activity() {
  const { userId, friends, loading: friendsLoading } = useSocial();
  const [items, setItems] = useState<FriendActivity[] | null>(null);
  const [failed, setFailed] = useState(false);
  useCalmLight();

  useEffect(() => {
    let stale = false;
    void supabase.rpc("get_friends_activity", { p_user_id: userId, limit_count: 60 }).then(({ data, error }) => {
      if (stale) return;
      if (error) console.error("Could not load activity:", error);
      setFailed(Boolean(error));
      setItems((data ?? []) as FriendActivity[]);
    });
    return () => { stale = true; };
  }, [userId, friends.length]);

  return (
    <div className="page">
      <header className="page-header"><h1>Activity</h1></header>
      {items === null || friendsLoading ? <div className="center"><Spinner /></div>
        : failed ? <Empty icon={<Pulse />} title="Couldn’t load activity">Check your connection, then come back to this page.</Empty>
        : items.length > 0 ? <Timeline items={items} showNames />
        : friends.length === 0 ? <Empty icon={<Users />} title="It’s quiet in here" action={<button type="button" className="button button-primary" onClick={() => go({ page: "friends", tab: "find" })}><UserPlus weight="bold" />Find People</button>}>Add friends to see what they’re watching.</Empty>
        : <Empty icon={<Pulse />} title="Nothing new">Your friends haven’t added any films lately.</Empty>}
    </div>
  );
}

/* ── Recommendations ─────────────────────────────────────────── */

export function Recommendations({ entryKey }: { entryKey: number }) {
  const { userId, recommendations, loading, markRecommendationsRead } = useSocial();
  const [view, setView] = useScreenState<"received" | "sent">(entryKey, "view", "received");
  // Keep the "new" marks for this visit even though opening the page reads them.
  const [fresh, setFresh] = useState<number[]>([]);
  useCalmLight();

  const received = recommendations.filter((r) => r.to_user_id === userId);
  const list = view === "received" ? received : recommendations.filter((r) => r.from_user_id === userId);
  const unread = received.filter((r) => !r.is_read).map((r) => r.id).join();
  useEffect(() => {
    if (!unread) return;
    setFresh((ids) => [...ids, ...unread.split(",").map(Number)]);
    void markRecommendationsRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unread]);

  return (
    <div className="page">
      <header className="page-header"><h1>Recommendations</h1></header>
      <Segmented label="Show" value={view} onChange={setView} options={[{ value: "received", label: "For You" }, { value: "sent", label: "Sent" }]} />
      <div className="tab" key={view}>
        {loading ? <div className="center"><Spinner /></div> : list.length === 0 ? (
          <Empty icon={<PaperPlaneTilt />} title={view === "received" ? "No recommendations yet" : "You haven’t sent any"}>
            {view === "received" ? "Films your friends pick for you will land here." : "Right-click any poster and choose Recommend to a Friend."}
          </Empty>
        ) : (
          <div className="feed">{list.map((r) => <RecommendationCard key={r.id} item={r} received={view === "received"} fresh={fresh.includes(r.id)} />)}</div>
        )}
      </div>
    </div>
  );
}

function RecommendationCard({ item, received, fresh }: { item: MovieRecommendation; received: boolean; fresh: boolean }) {
  const { have, open } = useOpenFilm()(item.movie_imdb_id);
  const other = received ? item.from_nickname : item.to_nickname;
  return (
    <article className="feed-item is-tall">
      <button type="button" className="feed-poster" onClick={open} disabled={!open} aria-label={item.movie_title}><Poster src={item.movie_poster} title={item.movie_title} width={96} /></button>
      <div className="feed-text">
        <p className="feed-who">{fresh && <span className="unread-dot" aria-label="New" />}
          <span>{received ? "From " : "To "}<button type="button" className="link-quiet" onClick={() => visitProfile(other)}>{other ?? "Someone"}</button> · {relativeTime(item.created_at)}</span>
        </p>
        <button type="button" className="feed-title" onClick={open} disabled={!open}>{item.movie_title}</button>
        <p className="feed-when">{[item.movie_year, splitList(item.movie_genre)[0], known(item.movie_imdb_rating) && `★ ${item.movie_imdb_rating}`].filter(Boolean).join(" · ")}</p>
        {item.message && <blockquote>{item.message}</blockquote>}
      </div>
      {received && !have && open && <button type="button" className="round-button" aria-label={`Add ${item.movie_title}`} title="Add to your collection" onClick={open}><Plus weight="bold" /></button>}
    </article>
  );
}

/* ── Someone's profile ───────────────────────────────────────── */

export function Profile({ nickname }: { nickname: string }) {
  const { userId } = useSocial();
  const [person, setPerson] = useState<PublicProfile | null | undefined>(undefined);
  const [items, setItems] = useState<FriendActivity[] | null>(null);
  useCalmLight();

  useEffect(() => {
    let stale = false;
    setPerson(undefined);
    void supabase.rpc("get_public_profile", { p_nickname: nickname }).then(({ data }) => {
      if (!stale) setPerson((data?.[0] as PublicProfile | undefined) ?? null);
    });
    return () => { stale = true; };
  }, [nickname]);

  const id = person?.user_id;
  const visible = person?.friendship_status === "accepted";
  useEffect(() => {
    if (!id || !visible) { setItems(null); return; }
    let stale = false;
    void supabase.rpc("get_profile_activity", { p_user_id: id, limit_count: 40 }).then(({ data }) => { if (!stale) setItems((data ?? []) as FriendActivity[]); });
    return () => { stale = true; };
  }, [id, visible]);

  if (person === undefined) return <div className="page"><div className="center"><Spinner /></div></div>;
  if (person === null) return <div className="page"><Empty icon={<Users />} title="Profile not found">There’s no one called {nickname}.</Empty></div>;

  return (
    <div className="page narrow">
      <section className="me">
        <Avatar name={person.nickname} size={84} />
        <div className="me-text">
          <h1>{person.nickname}</h1>
          {person.bio && <p>{person.bio}</p>}
          {person.user_id !== userId && (
            <div className="me-actions">
              <FriendButton large userId={person.user_id} status={person.friendship_status} friendshipId={person.friendship_id} name={person.nickname}
                onChange={(status) => setPerson({ ...person, friendship_status: status })} />
            </div>
          )}
        </div>
        <dl className="stats">
          <div><dd>{Number(person.watched_count)}</dd><dt>Watched</dt></div>
          <div><dd>{Number(person.watchlist_count)}</dd><dt>Watchlist</dt></div>
          <div><dd>{Number(person.favorite_count)}</dd><dt>Favorites</dt></div>
        </dl>
      </section>
      {visible ? (
        items === null ? <div className="center"><Spinner /></div>
          : items.length === 0 ? <Empty icon={<Pulse />} title="No activity yet" />
          : <Timeline items={items} showNames={false} />
      ) : person.user_id !== userId && (
        <Empty icon={<Lock />} title="Friends only">Become friends to see what {person.nickname} is watching.</Empty>
      )}
    </div>
  );
}
