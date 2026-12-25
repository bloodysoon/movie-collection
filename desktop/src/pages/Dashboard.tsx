import { useEffect, useMemo, type CSSProperties, type ReactNode } from "react";
import { CaretRight, ChartBar, FilmSlate, Plus, Television } from "@phosphor-icons/react";
import { openLog } from "@/timeline";
import type { Movie } from "@/types/movie";
import { Columns, CountUp, Heatmap, Panel, Ranking, Split, Tips, type Column } from "~/components/charts";
import { Empty, Pick, Segmented } from "~/components/controls";
import { Poster } from "~/components/Poster";
import { addDays, formatDay, MONTHS, today, weekday, WEEKDAYS } from "~/lib/dates";
import {
  actorsOf, average, calendar, countBy, countriesOf, directorsOf, genresOf, hours, imdbOf, longestStreak, minutesOf, oscarsOf, tally, totalMinutes,
} from "~/lib/stats";
import { known, plural } from "~/lib/util";
import { useLibrary } from "~/state/library";
import { go, useScreenState } from "~/state/nav";
import { ambient } from "~/state/ui";
import { useHistory, type Viewing } from "~/state/timeline";

type Kind = "all" | "films" | "series";
type Unit = [one: string, many: string];
/** What is counted when titles are compared. */
const TITLES: Record<Kind, Unit> = { all: ["title", "titles"], films: ["film", "films"], series: ["series", "series"] };
/** What is counted when time is compared. */
const TIMES: Record<Exclude<Kind, "all">, Unit> = { films: ["film", "films"], series: ["episode", "episodes"] };
const KINDS = [{ value: "all" as const, label: "All" }, { value: "films" as const, label: "Films" }, { value: "series" as const, label: "Series" }];
const kindOf = (v: Viewing) => (v.episode ? "series" : "films");
/** "2 films, 5 episodes" */
const countText = (list: Viewing[]) => {
  const episodes = list.filter((v) => v.episode).length, films = list.length - episodes;
  return [films && plural(films, "film"), episodes && plural(episodes, "episode")].filter(Boolean).join(", ");
};
const own = (movie: Movie) => (movie.rating != null ? Number(movie.rating) : null);
const search = (name: string) => go({ page: "library", filter: "all", search: name });
const openFilm = (movie: Movie, origin?: string) => go({ page: "movie", id: movie.id, origin });

export function Dashboard({ entryKey }: { entryKey: number }) {
  const { movies, loading } = useLibrary();
  const { viewings: everything, active, isSeries } = useHistory();
  const [kind, setKind] = useScreenState<Kind>(entryKey, "kind", "all");
  const [chosen, setScope] = useScreenState(entryKey, "scope", "");

  const viewings = useMemo(() => (kind === "all" ? everything : everything.filter((v) => kindOf(v) === kind)), [everything, kind]);
  const years = useMemo(() => [...new Set(everything.map((v) => v.day.slice(0, 4)))], [everything]);
  const scope = years.includes(chosen) ? chosen : "";
  const shown = useMemo(() => (scope ? viewings.filter((v) => v.day.startsWith(scope)) : viewings), [viewings, scope]);
  const collection = useMemo(() => (kind === "all" ? movies : movies.filter((m) => isSeries(m) === (kind === "series"))), [movies, kind, isSeries]);
  useEffect(() => { ambient.set(shown[0]?.movie.poster ?? null); }, [shown]);

  if (loading) return <div className="page" aria-busy="true"><div className="bone" style={{ height: 260, borderRadius: 24 }} /></div>;
  if (everything.length === 0) {
    return (
      <Empty icon={<ChartBar />} title="Nothing to count yet" action={
        <button type="button" className="button button-primary" onClick={() => openLog()}><Plus weight="bold" />Log a Film</button>
      }>Mark a film as watched and your numbers start here.</Empty>
    );
  }

  return (
    <Tips className="page dashboard">
      <header className="page-header">
        <h1>Dashboard</h1>
        <div className="page-tools">
          <Segmented label="Films or series" value={kind} onChange={setKind} options={KINDS} />
          <Pick label="Period" value={scope} onChange={setScope} options={[{ value: "", label: "All Time" }, ...years.map((y) => ({ value: y, label: y }))]} />
        </div>
      </header>
      {shown.length === 0 ? (
        <Empty key={kind + scope} icon={kind === "series" ? <Television /> : <ChartBar />} title={`No ${kind === "series" ? "episodes" : "films"}${scope ? ` in ${scope}` : " yet"}`} action={
          scope
            ? <button type="button" className="button button-primary" onClick={() => setScope("")}>Show All Time</button>
            : <button type="button" className="button button-primary" onClick={() => openLog()}><Plus weight="bold" />Log {kind === "series" ? "an Episode" : "a Film"}</button>
        }>{kind === "series" ? "Mark an episode as watched and your series are counted here." : "Mark a film as watched and your numbers start here."}</Empty>
      ) : (
        <div className="panels" key={kind + scope}>
          <Hero shown={shown} scope={scope} kind={kind} />
          {kind === "all" && <Kinds shown={shown} onPick={setKind} />}
          <Tiles shown={shown} viewings={viewings} scope={scope} kind={kind} />
          <Calendar shown={shown} scope={scope} />
          <Rhythm shown={shown} scope={scope} years={years} kind={kind} />
          <Weekdays shown={shown} kind={kind} />
          <Taste shown={shown} movies={collection} isSeries={isSeries} kind={kind} watching={active.filter((a) => kind === "all" || isSeries(a.movie) === (kind === "series")).length} />
          <Genres shown={shown} unit={TITLES[kind]} />
          <Ratings shown={shown} unit={TITLES[kind]} />
          <Disagreements shown={shown} />
          <People title={kind === "series" ? "Creators and Directors" : "Directors"} shown={shown} names={directorsOf} unit={TITLES[kind]} />
          <People title="Actors" shown={shown} names={actorsOf} unit={TITLES[kind]} />
          <Decades shown={shown} unit={TITLES[kind]} />
          <Countries shown={shown} unit={TITLES[kind]} />
          <Records shown={shown} kind={kind} isSeries={isSeries} />
        </div>
      )}
    </Tips>
  );
}

const titlesOf = (viewings: Viewing[]) => [...new Map(viewings.map((v) => [v.movie.id, v.movie])).values()];

/* ── A wall of what you watched, newest first ─────────────────── */

function Hero({ shown, scope, kind }: { shown: Viewing[]; scope: string; kind: Kind }) {
  const minutes = totalMinutes(shown), days = minutes / 60 / 24;
  const latest = useMemo(() => {
    const seen = new Set<number>();
    return shown.filter((v) => known(v.movie.poster) && !seen.has(v.movie.id) && seen.add(v.movie.id));
  }, [shown]);
  const rows = latest.length >= 24 ? 3 : latest.length >= 12 ? 2 : 1;
  // Only full columns, so the wall has no holes.
  const wall = latest.slice(0, Math.min(rows * 14, latest.length - (latest.length % rows)));
  const what = { all: "in front of the screen", films: "of film", series: "of series" }[kind];
  return (
    <section className="panel marquee" data-rows={rows} style={{ "--span": 12 } as CSSProperties}>
      <div className="marquee-wall">
        <div className="marquee-plane">
          {wall.map((v, i) => (
            <button key={v.movie.id} type="button" aria-label={v.movie.title} data-tip={`${v.movie.title}|${formatDay(v.day)}`} style={{ animationDelay: `${Math.floor(i / rows) * 45 + (i % rows) * 30}ms` }} onClick={() => openFilm(v.movie)}>
              <Poster src={v.movie.poster} title={v.movie.title} width={220} eager />
            </button>
          ))}
        </div>
      </div>
      <div className="marquee-text">
        <p className="marquee-number"><CountUp value={Math.round(minutes / 60)} /><span>hours</span></p>
        <p>{what}{scope ? ` in ${scope}` : " so far"}{days >= 1 && `. That’s ${days < 10 ? days.toFixed(1) : Math.round(days)} days without a break`}.</p>
      </div>
    </section>
  );
}

/* ── Films next to series ────────────────────────────────────── */

function Kinds({ shown, onPick }: { shown: Viewing[]; onPick: (kind: Kind) => void }) {
  const films = shown.filter((v) => !v.episode), episodes = shown.filter((v) => v.episode);
  const total = totalMinutes(shown);
  const sides = [
    { kind: "films" as const, tone: "one", name: "Films", icon: <FilmSlate weight="fill" />, list: films, what: plural(titlesOf(films).length, "film") + (films.length > titlesOf(films).length ? `, ${plural(films.length, "viewing")}` : "") },
    { kind: "series" as const, tone: "two", name: "Series", icon: <Television weight="fill" />, list: episodes, what: `${plural(titlesOf(episodes).length, "series", "series")}, ${plural(episodes.length, "episode")}` },
  ];
  return (
    <section className="panel kinds" style={{ "--span": 12 } as CSSProperties} aria-label="Films and series">
      <div className="kinds-sides">
        {sides.map((side) => {
          const minutes = totalMinutes(side.list), latest = side.list[0];
          return (
            <button key={side.kind} type="button" onClick={() => onPick(side.kind)} aria-label={`Show only ${side.name.toLowerCase()}`}>
              <span className="kinds-icon" data-tone={side.tone}>{side.icon}</span>
              <span className="kinds-name">{side.name}<CaretRight weight="bold" /></span>
              <span className="kinds-hours">{hours(minutes)}{total > 0 && <small>{Math.round((minutes / total) * 100)}%</small>}</span>
              <span className="kinds-what">{side.list.length ? side.what : "Nothing watched yet"}{latest && <><br />Last: {latest.movie.title}</>}</span>
            </button>
          );
        })}
      </div>
      {total > 0 && <div className="split-bar" aria-hidden>{sides.map((side) => { const minutes = totalMinutes(side.list); return minutes > 0 && <span key={side.kind} data-tone={side.tone} style={{ flexGrow: minutes }} data-tip={`${hours(minutes)}|${side.name}`} />; })}</div>}
    </section>
  );
}

function Tiles({ shown, viewings, scope, kind }: { shown: Viewing[]; viewings: Viewing[]; scope: string; kind: Kind }) {
  const titles = titlesOf(shown);
  const rated = titles.map(own).filter((r): r is number => r !== null);
  const mean = average(rated);
  const streak = longestStreak(shown);
  const oscars = titles.reduce((sum, m) => sum + oscarsOf(m), 0);
  const [one, many] = TITLES[kind];

  /** This year is compared with last year up to the same date. */
  const change = (of: "films" | "series") => {
    const here = shown.filter((v) => kindOf(v) === of);
    if (scope) {
      const last = String(Number(scope) - 1), current = today().startsWith(scope);
      const until = current ? today().slice(4) : "-12-31";
      const before = viewings.filter((v) => kindOf(v) === of && v.day.startsWith(last) && v.day.slice(4) <= until).length;
      if (before) {
        const more = here.length - before;
        return more === 0 ? `Same as ${last}` : `${Math.abs(more)} ${more > 0 ? "more" : "fewer"} than ${current ? `${last} by now` : last}`;
      }
    }
    const again = here.filter((v) => v.again).length;
    return again ? plural(again, "rewatch", "rewatches") : "";
  };
  const count = (of: "films" | "series") => ({
    label: of === "films" ? "Films watched" : "Episodes watched", value: shown.filter((v) => kindOf(v) === of).length.toLocaleString("en-US"), note: change(of),
  });
  const lengths = shown.map((v) => v.minutes).filter(Boolean);
  const length = { label: "Average length", value: `${Math.round(average(lengths) ?? 0)} min`, note: kind === "series" ? "per episode" : "per film" };
  const tiles = [
    ...(kind === "all" ? [count("films"), count("series")] : [count(kind)]),
    ...(kind === "series" ? [{ label: "Series", value: String(titles.length), note: "with at least one episode" }] : []),
    { label: "Your average rating", value: mean === null ? "–" : mean.toFixed(1), note: rated.length ? `${plural(rated.length, one, many)} rated` : `Rate ${many} to see it` },
    ...(kind === "all" ? [] : [length]),
    { label: "Best streak", value: plural(streak, "week"), note: kind === "all" ? "with something every week" : `with ${kind === "films" ? "a film" : "an episode"} every week` },
    ...(kind === "series" ? [] : [{ label: "Oscars", value: String(oscars), note: "won by films you watched" }]),
  ];
  return (
    <dl className="tiles">
      {tiles.map((t) => <div key={t.label} className="panel tile"><dt>{t.label}</dt><dd>{t.value}</dd><p>{t.note}</p></div>)}
    </dl>
  );
}

function Calendar({ shown, scope }: { shown: Viewing[]; scope: string }) {
  const now = today();
  const days = scope ? calendar(`${scope}-01-01`, `${scope}-12-31`) : calendar(addDays(now, -364 - weekday(now)), now);
  const byDay = useMemo(() => Map.groupBy(shown, (v) => v.day), [shown]);
  const guesses = shown.filter((v) => v.entryId === undefined).length;
  return (
    <Panel title={scope ? `Every Day of ${scope}` : "The Last 12 Months"} span={12}
      note={guesses > 0 && <>{plural(guesses, "film has", "films have")} no exact date, so the day you marked {guesses === 1 ? "it" : "them"} is used. <button type="button" className="link" onClick={() => go({ page: "timeline" })}>Set dates</button></>}>
      <Heatmap days={days} counts={countBy(shown, (v) => v.day)} tell={(day) => countText(byDay.get(day) ?? [])} />
    </Panel>
  );
}

/** Films or episodes are counted; together they are measured in hours, because one of each is not the same. */
function columnsOf(shown: Viewing[], kind: Kind, slots: Array<{ key: string | number; label: string; name?: string }>, keyOf: (v: Viewing) => string | number): Column[] {
  if (kind !== "all") {
    const counts = countBy(shown, keyOf);
    return slots.map(({ key, ...slot }) => ({ ...slot, value: counts.get(key) ?? 0 }));
  }
  const sums = new Map<string | number, [number, number]>();
  for (const v of shown) { const sum = sums.get(keyOf(v)) ?? [0, 0]; sum[v.episode ? 1 : 0] += v.minutes; sums.set(keyOf(v), sum); }
  return slots.map(({ key, ...slot }) => {
    const split = sums.get(key) ?? [0, 0], value = split[0] + split[1];
    return { ...slot, value, split, top: value ? hours(value) : "", told: value ? [split[0] && `Films ${hours(split[0])}`, split[1] && `Series ${hours(split[1])}`].filter(Boolean).join(", ") : "Nothing" };
  });
}
const KEY = <span className="legend"><i data-tone="one" />Films<i data-tone="two" />Series</span>;
const unitOf = (kind: Kind) => (kind === "all" ? TITLES.all : TIMES[kind]);

function Rhythm({ shown, scope, years, kind }: { shown: Viewing[]; scope: string; years: string[]; kind: Kind }) {
  const what = { all: "Hours", films: "Films", series: "Episodes" }[kind];
  let data: Column[], title: string;
  if (!scope && years.length > 2) {
    const first = Number(years[years.length - 1]), last = Number(years[0]);
    const slots = Array.from({ length: Math.min(12, last - first + 1) }, (_, i) => String(last - Math.min(11, last - first) + i)).map((y) => ({ key: y, label: y }));
    data = columnsOf(shown, kind, slots, (v) => v.day.slice(0, 4));
    title = `${what} per Year`;
  } else {
    const [year, month] = today().split("-").map(Number);
    const slots = Array.from({ length: 12 }, (_, i) => {
      const at = scope ? new Date(Number(scope), i, 1) : new Date(year, month - 12 + i, 1);
      return { key: `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}`, label: MONTHS[at.getMonth()].slice(0, 3), name: `${MONTHS[at.getMonth()]} ${at.getFullYear()}` };
    });
    data = columnsOf(shown, kind, slots, (v) => v.day.slice(0, 7));
    title = `${what} per Month`;
  }
  return <Panel title={title} span={6} className="is-wide" note={kind === "all" && KEY}><Columns data={data} unit={unitOf(kind)} /></Panel>;
}

function Weekdays({ shown, kind }: { shown: Viewing[]; kind: Kind }) {
  const slots = WEEKDAYS.map((name, i) => ({ key: i, label: name[0], name }));
  return <Panel title={{ all: "Days of the Week", films: "Movie Nights", series: "Series Nights" }[kind]} span={3}><Columns data={columnsOf(shown, kind, slots, (v) => weekday(v.day))} unit={unitOf(kind)} /></Panel>;
}

function Taste({ shown, movies, watching, isSeries, kind }: { shown: Viewing[]; movies: Movie[]; watching: number; isSeries: (movie: Movie) => boolean; kind: Kind }) {
  const films = titlesOf(shown);
  const liked = films.filter((m) => m.liked === true).length;
  const disliked = films.filter((m) => m.liked === false).length;
  const waiting = movies.filter((m) => m.status === "watchlist"), waitingSeries = waiting.filter(isSeries).length;
  // How long a whole series takes is not known, so those are only counted.
  const minutes = waiting.filter((m) => !isSeries(m)).reduce((sum, m) => sum + minutesOf(m), 0);
  const next = [minutes > 0 && hours(minutes) + (waitingSeries ? " of films" : ""), waitingSeries > 0 && plural(waitingSeries, "series", "series")].filter(Boolean).join(" and ") || "Nothing";
  return (
    <Panel title="Your Verdict" span={3} className="taste">
      <Split parts={[{ name: "Liked", value: liked, tone: "one" }, { name: "Disliked", value: disliked, tone: "two" }, { name: "No opinion", value: films.length - liked - disliked, tone: "rest" }]} />
      <p className="taste-next">
        <b>{next}</b> still waiting on your Watchlist{watching > 0 && `, ${watching} in progress`}.
      </p>
    </Panel>
  );
}

function Genres({ shown, unit }: { shown: Viewing[]; unit: Unit }) {
  return <Panel title="Genres" span={5}><Ranking data={tally(titlesOf(shown), genresOf, 8)} unit={unit} onPick={(genre) => go({ page: "library", filter: "all", genre })} /></Panel>;
}

function Ratings({ shown, unit }: { shown: Viewing[]; unit: Unit }) {
  const rated = titlesOf(shown).map(own).filter((r): r is number => r !== null && r > 0);
  const counts = countBy(rated, (r) => Math.min(10, Math.max(1, Math.round(r))));
  const mean = average(rated);
  return (
    <Panel title="How You Rate" span={7} note={rated.length > 0 && "Your scores from 1 to 10"}>
      {mean !== null
        ? <Columns data={Array.from({ length: 10 }, (_, i) => ({ label: String(i + 1), name: `Rated ${i + 1}`, value: counts.get(i + 1) ?? 0 }))} unit={unit} mark={{ at: (mean - 0.5) / 10, text: `Average ${mean.toFixed(1)}` }} />
        : <p className="panel-empty">Rate a few {unit[1]} and your scores will show up here.</p>}
    </Panel>
  );
}

/** Where your score and the crowd's are furthest apart. */
function Disagreements({ shown }: { shown: Viewing[] }) {
  const pairs = titlesOf(shown).flatMap((movie) => {
    const you = own(movie), imdb = imdbOf(movie);
    return you !== null && imdb !== null ? [{ movie, you, imdb, gap: you - imdb }] : [];
  }).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap)).slice(0, 7).sort((a, b) => b.gap - a.gap);
  return (
    <Panel title="You Against the Crowd" span={12} note={pairs.length > 0 && <span className="legend"><i data-tone="one" />You<i data-tone="two" />IMDb</span>}>
      {pairs.length > 0 ? (
        <ul className="gaps">
          {pairs.map(({ movie, you, imdb }) => (
            <li key={movie.id}>
              <button type="button" onClick={() => openFilm(movie, `gap:${movie.id}`)} data-tip={`You ${you.toFixed(1)}, IMDb ${imdb.toFixed(1)}|${movie.title}`}>
                <span className="gap-poster" data-poster={`gap:${movie.id}`}><Poster src={movie.poster} title={movie.title} width={40} /></span>
                <span className="gap-title">{movie.title}</span>
                <span className="gap-track">
                  <span className="gap-line" style={{ left: `${Math.min(you, imdb) * 10}%`, width: `${Math.abs(you - imdb) * 10}%` }} />
                  <i data-tone="two" style={{ left: `${imdb * 10}%` }} /><i data-tone="one" style={{ left: `${you * 10}%` }} />
                </span>
                <span className="gap-value">{you > imdb ? "+" : "−"}{Math.abs(you - imdb).toFixed(1)}</span>
              </button>
            </li>
          ))}
          <li className="gap-scale" aria-hidden><span><i>0</i><i>5</i><i>10</i></span></li>
        </ul>
      ) : <p className="panel-empty">Rate what you watched to see where you and IMDb disagree.</p>}
    </Panel>
  );
}

function People({ title, shown, names, unit }: { title: string; shown: Viewing[]; names: (movie: Movie) => string[]; unit: Unit }) {
  const data = tally(titlesOf(shown), names, 6).map((t) => ({
    name: t.name, count: t.count,
    extra: <span className="stack-posters" aria-hidden>{t.movies.slice(0, 3).map((m) => <Poster key={m.id} src={m.poster} title={m.title} width={40} />)}</span>,
  }));
  return <Panel title={title} span={6}>{data.length > 0 ? <Ranking data={data} unit={unit} onPick={search} /> : <p className="panel-empty">IMDb doesn’t list any for these.</p>}</Panel>;
}

function Decades({ shown, unit }: { shown: Viewing[]; unit: Unit }) {
  const films = titlesOf(shown).filter((m) => m.year);
  if (films.length === 0) return null;
  const counts = countBy(films, (m) => Math.floor(m.year! / 10) * 10);
  const all = [...counts.keys()] as number[];
  const first = Math.min(...all), last = Math.max(...all);
  const data = Array.from({ length: (last - first) / 10 + 1 }, (_, i) => first + i * 10)
    .map((d) => ({ label: `${String(d).slice(2)}s`, name: `${d}s`, value: counts.get(d) ?? 0 }));
  return <Panel title="Decades" span={7}><Columns data={data} unit={unit} /></Panel>;
}

function Countries({ shown, unit }: { shown: Viewing[]; unit: Unit }) {
  return <Panel title="Around the World" span={5}><Ranking data={tally(titlesOf(shown), countriesOf, 6)} unit={unit} onPick={(name) => go({ page: "library", filter: "all", search: name })} /></Panel>;
}

function Records({ shown, kind, isSeries }: { shown: Viewing[]; kind: Kind; isSeries: (movie: Movie) => boolean }) {
  const films = titlesOf(shown);
  const seen = countBy(shown.filter((v) => v.episode), (v) => v.movie.id);
  const top = (value: (m: Movie) => number | null, direction: 1 | -1 = 1) =>
    films.filter((m) => value(m)).sort((a, b) => direction * (value(b)! - value(a)!))[0];
  // An episode is always shorter than a film, so lengths are compared among films.
  const length = (m: Movie) => (isSeries(m) ? null : minutesOf(m));
  const records: Array<readonly [string, Movie | undefined, (movie: Movie) => ReactNode]> = kind === "series" ? [
    ["Most episodes", top((m) => seen.get(m.id) ?? null), (m) => plural(seen.get(m.id) ?? 0, "episode")],
    ["Your favorite", top(own), (m) => `You gave it ${own(m)}`],
    ["Best on IMDb", top(imdbOf), (m) => `IMDb ${imdbOf(m)}`],
    ["Oldest", top((m) => m.year ?? null, -1), (m) => m.year],
    ["Newest", top((m) => m.year ?? null), (m) => m.year],
    ["Longest episodes", top(minutesOf), (m) => m.runtime],
  ] : [
    ["Longest", top(length), (m: Movie) => m.runtime],
    ["Shortest", top(length, -1), (m: Movie) => m.runtime],
    ["Oldest", top((m) => m.year ?? null, -1), (m: Movie) => m.year],
    ["Your favorite", top(own), (m: Movie) => `You gave it ${own(m)}`],
    ["Critics’ pick", top((m) => Number(m.metascore) || null), (m: Movie) => `Metascore ${m.metascore}`],
    ["Most Oscars", top(oscarsOf), (m: Movie) => plural(oscarsOf(m), "Oscar")],
  ];
  return (
    <Panel title="Record Holders" span={12}>
      <ul className="records">
        {records.map(([label, movie, detail]) => movie && (
          <li key={label}>
            <button type="button" onClick={() => openFilm(movie, `record-${label}:${movie.id}`)}>
              <span data-poster={`record-${label}:${movie.id}`}><Poster src={movie.poster} title={movie.title} width={150} /></span>
              <small>{label}</small><b>{movie.title}</b><small>{detail(movie)}</small>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
