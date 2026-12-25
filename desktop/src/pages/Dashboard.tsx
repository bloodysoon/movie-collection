import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { ChartBar, Plus } from "@phosphor-icons/react";
import { openLog } from "@/timeline";
import type { Movie } from "@/types/movie";
import { Columns, CountUp, Heatmap, Panel, Ranking, Split, Tips, type Column } from "~/components/charts";
import { Empty, Pick } from "~/components/controls";
import { Poster } from "~/components/Poster";
import { addDays, formatDay, MONTHS, today, weekday, WEEKDAYS } from "~/lib/dates";
import {
  actorsOf, average, calendar, countBy, countriesOf, directorsOf, genresOf, hours, imdbOf, longestStreak, minutesOf, oscarsOf, tally, totalMinutes,
} from "~/lib/stats";
import { plural } from "~/lib/util";
import { useLibrary } from "~/state/library";
import { go, useScreenState } from "~/state/nav";
import { ambient } from "~/state/ui";
import { useFilmLog, type Viewing } from "~/state/timeline";

const FILMS: [string, string] = ["film", "films"];
const STRIPES = 140;
const own = (movie: Movie) => (movie.rating != null ? Number(movie.rating) : null);
const search = (name: string) => go({ page: "library", filter: "all", search: name });
const openFilm = (movie: Movie, origin?: string) => go({ page: "movie", id: movie.id, origin });

export function Dashboard({ entryKey }: { entryKey: number }) {
  const { movies, loading } = useLibrary();
  const { viewings, watching } = useFilmLog();
  const [chosen, setScope] = useScreenState(entryKey, "scope", "");

  const years = useMemo(() => [...new Set(viewings.map((v) => v.day.slice(0, 4)))], [viewings]);
  const scope = years.includes(chosen) ? chosen : "";
  const shown = useMemo(() => (scope ? viewings.filter((v) => v.day.startsWith(scope)) : viewings), [viewings, scope]);
  useEffect(() => { ambient.set(shown[0]?.movie.poster ?? null); }, [shown]);

  if (loading) return <div className="page" aria-busy="true"><div className="bone" style={{ height: 260, borderRadius: 24 }} /></div>;
  if (viewings.length === 0) {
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
          <Pick label="Period" value={scope} onChange={setScope} options={[{ value: "", label: "All Time" }, ...years.map((y) => ({ value: y, label: y }))]} />
        </div>
      </header>
      <div className="panels" key={scope}>
        <Hero shown={shown} scope={scope} />
        <Tiles shown={shown} viewings={viewings} scope={scope} />
        <Calendar shown={shown} scope={scope} />
        <Rhythm shown={shown} scope={scope} years={years} />
        <Weekdays shown={shown} />
        <Taste shown={shown} movies={movies} watching={watching} />
        <Genres shown={shown} />
        <Ratings shown={shown} />
        <Disagreements shown={shown} />
        <People title="Directors" shown={shown} names={directorsOf} />
        <People title="Actors" shown={shown} names={actorsOf} />
        <Decades shown={shown} />
        <Countries shown={shown} />
        <Records shown={shown} />
      </div>
    </Tips>
  );
}

const filmsOf = (viewings: Viewing[]) => [...new Map(viewings.map((v) => [v.movie.id, v.movie])).values()];

/* ── Every film as a strip of its own poster, in the order you saw them ── */

function Hero({ shown, scope }: { shown: Viewing[]; scope: string }) {
  const minutes = totalMinutes(shown);
  const [near, setNear] = useState("");
  const strips = shown.slice(0, STRIPES).reverse();
  const days = minutes / 60 / 24;
  return (
    <section className="panel spectrum" style={{ "--span": 12 } as CSSProperties}>
      <div className="spectrum-strips">
        {strips.map((v, i) => (
          <button key={v.key} type="button" aria-label={v.movie.title} data-tip={`${v.movie.title}|${formatDay(v.day)}`}
            style={{ animationDelay: `${(i / strips.length) * 500}ms` }} onPointerEnter={() => setNear(v.key)} onFocus={() => setNear(v.key)} onClick={() => openFilm(v.movie)}>
            <Poster src={v.movie.poster} title={v.movie.title} width={near === v.key ? 220 : 40} previewWidth={40} eager />
          </button>
        ))}
      </div>
      <div className="spectrum-text">
        <p className="spectrum-number"><CountUp value={Math.round(minutes / 60)} /><span>hours</span></p>
        <p>
          {scope ? `of film in ${scope}` : "of film so far"}
          {days >= 1 && `, ${days < 10 ? days.toFixed(1) : Math.round(days)} days back to back`}. Each strip is a film you watched, from first to latest.
        </p>
      </div>
    </section>
  );
}

function Tiles({ shown, viewings, scope }: { shown: Viewing[]; viewings: Viewing[]; scope: string }) {
  const films = filmsOf(shown);
  const rated = films.map(own).filter((r): r is number => r !== null);
  const mean = average(rated);
  const streak = longestStreak(shown);
  const oscars = films.reduce((sum, m) => sum + oscarsOf(m), 0);
  const again = shown.filter((v) => v.again).length;

  // This year is compared with last year up to the same date.
  let change = "";
  if (scope) {
    const last = String(Number(scope) - 1);
    const until = today().startsWith(scope) ? today().slice(4) : "-12-31";
    const before = viewings.filter((v) => v.day.startsWith(last) && v.day.slice(4) <= until).length;
    if (before) {
      const more = shown.length - before;
      change = more === 0 ? `Same as ${last}` : `${Math.abs(more)} ${more > 0 ? "more" : "fewer"} than ${today().startsWith(scope) ? `${last} by now` : last}`;
    }
  }
  const tiles = [
    { label: "Films watched", value: shown.length.toLocaleString("en-US"), note: change || (again ? `${plural(again, "rewatch", "rewatches")}` : "") },
    { label: "Your average rating", value: mean === null ? "–" : mean.toFixed(1), note: rated.length ? `${plural(rated.length, "film")} rated` : "Rate films to see it" },
    { label: "Average length", value: `${Math.round(average(films.map(minutesOf).filter(Boolean)) ?? 0)} min`, note: "per film" },
    { label: "Best streak", value: plural(streak, "week"), note: "with a film every week" },
    { label: "Oscars", value: String(oscars), note: "won by films you watched" },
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
  const guesses = shown.filter((v) => v.entryId === undefined).length;
  return (
    <Panel title={scope ? `Every Day of ${scope}` : "The Last 12 Months"} span={12}
      note={guesses > 0 && <>{plural(guesses, "film has", "films have")} no exact date, so the day you marked {guesses === 1 ? "it" : "them"} is used. <button type="button" className="link" onClick={() => go({ page: "timeline" })}>Set dates</button></>}>
      <Heatmap days={days} counts={countBy(shown, (v) => v.day)} />
    </Panel>
  );
}

function Rhythm({ shown, scope, years }: { shown: Viewing[]; scope: string; years: string[] }) {
  let data: Column[], title: string;
  if (!scope && years.length > 2) {
    const counts = countBy(shown, (v) => v.day.slice(0, 4));
    const first = Number(years[years.length - 1]), last = Number(years[0]);
    data = Array.from({ length: Math.min(12, last - first + 1) }, (_, i) => String(last - Math.min(11, last - first) + i)).map((y) => ({ label: y, value: counts.get(y) ?? 0 }));
    title = "Films per Year";
  } else {
    const counts = countBy(shown, (v) => v.day.slice(0, 7));
    const [year, month] = today().split("-").map(Number);
    data = Array.from({ length: 12 }, (_, i) => {
      const at = scope ? new Date(Number(scope), i, 1) : new Date(year, month - 12 + i, 1);
      const key = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}`;
      return { label: MONTHS[at.getMonth()].slice(0, 3), name: `${MONTHS[at.getMonth()]} ${at.getFullYear()}`, value: counts.get(key) ?? 0 };
    });
    title = "Films per Month";
  }
  return <Panel title={title} span={6} className="is-wide"><Columns data={data} unit={FILMS} /></Panel>;
}

function Weekdays({ shown }: { shown: Viewing[] }) {
  const counts = countBy(shown, (v) => weekday(v.day));
  return <Panel title="Movie Nights" span={3}><Columns data={WEEKDAYS.map((name, i) => ({ label: name[0], name, value: counts.get(i) ?? 0 }))} unit={FILMS} /></Panel>;
}

function Taste({ shown, movies, watching }: { shown: Viewing[]; movies: Movie[]; watching: number }) {
  const films = filmsOf(shown);
  const liked = films.filter((m) => m.liked === true).length;
  const disliked = films.filter((m) => m.liked === false).length;
  const waiting = movies.filter((m) => m.status === "watchlist");
  return (
    <Panel title="Your Verdict" span={3} className="taste">
      <Split parts={[{ name: "Liked", value: liked, tone: "one" }, { name: "Disliked", value: disliked, tone: "two" }, { name: "No opinion", value: films.length - liked - disliked, tone: "rest" }]} />
      <p className="taste-next">
        <b>{hours(waiting.reduce((sum, m) => sum + minutesOf(m), 0))}</b> still waiting on your Watchlist{watching > 0 && `, ${watching} in progress`}.
      </p>
    </Panel>
  );
}

function Genres({ shown }: { shown: Viewing[] }) {
  return <Panel title="Genres" span={5}><Ranking data={tally(filmsOf(shown), genresOf, 8)} unit={FILMS} onPick={(genre) => go({ page: "library", filter: "all", genre })} /></Panel>;
}

function Ratings({ shown }: { shown: Viewing[] }) {
  const rated = filmsOf(shown).map(own).filter((r): r is number => r !== null && r > 0);
  const counts = countBy(rated, (r) => Math.min(10, Math.max(1, Math.round(r))));
  const mean = average(rated);
  return (
    <Panel title="How You Rate" span={7} note={rated.length > 0 && "Your scores from 1 to 10"}>
      {mean !== null
        ? <Columns data={Array.from({ length: 10 }, (_, i) => ({ label: String(i + 1), name: `Rated ${i + 1}`, value: counts.get(i + 1) ?? 0 }))} unit={FILMS} mark={{ at: (mean - 0.5) / 10, text: `Average ${mean.toFixed(1)}` }} />
        : <p className="panel-empty">Rate a few films and your scores will show up here.</p>}
    </Panel>
  );
}

/** Where your score and the crowd's are furthest apart. */
function Disagreements({ shown }: { shown: Viewing[] }) {
  const pairs = filmsOf(shown).flatMap((movie) => {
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
      ) : <p className="panel-empty">Rate films to see where you and IMDb disagree.</p>}
    </Panel>
  );
}

function People({ title, shown, names }: { title: string; shown: Viewing[]; names: (movie: Movie) => string[] }) {
  const data = tally(filmsOf(shown), names, 6).map((t) => ({
    name: t.name, count: t.count,
    extra: <span className="stack-posters" aria-hidden>{t.movies.slice(0, 3).map((m) => <Poster key={m.id} src={m.poster} title={m.title} width={40} />)}</span>,
  }));
  return <Panel title={title} span={6}><Ranking data={data} unit={FILMS} onPick={search} /></Panel>;
}

function Decades({ shown }: { shown: Viewing[] }) {
  const films = filmsOf(shown).filter((m) => m.year);
  if (films.length === 0) return null;
  const counts = countBy(films, (m) => Math.floor(m.year! / 10) * 10);
  const all = [...counts.keys()] as number[];
  const first = Math.min(...all), last = Math.max(...all);
  const data = Array.from({ length: (last - first) / 10 + 1 }, (_, i) => first + i * 10)
    .map((d) => ({ label: `${String(d).slice(2)}s`, name: `${d}s`, value: counts.get(d) ?? 0 }));
  return <Panel title="Decades" span={7}><Columns data={data} unit={FILMS} /></Panel>;
}

function Countries({ shown }: { shown: Viewing[] }) {
  return <Panel title="Around the World" span={5}><Ranking data={tally(filmsOf(shown), countriesOf, 6)} unit={FILMS} onPick={(name) => go({ page: "library", filter: "all", search: name })} /></Panel>;
}

function Records({ shown }: { shown: Viewing[] }) {
  const films = filmsOf(shown);
  const top = (value: (m: Movie) => number | null, direction: 1 | -1 = 1) =>
    films.filter((m) => value(m)).sort((a, b) => direction * (value(b)! - value(a)!))[0];
  const records = [
    ["Longest", top(minutesOf), (m: Movie) => m.runtime],
    ["Shortest", top(minutesOf, -1), (m: Movie) => m.runtime],
    ["Oldest", top((m) => m.year ?? null, -1), (m: Movie) => m.year],
    ["Your favorite", top(own), (m: Movie) => `You gave it ${own(m)}`],
    ["Critics’ pick", top((m) => Number(m.metascore) || null), (m: Movie) => `Metascore ${m.metascore}`],
    ["Most Oscars", top(oscarsOf), (m: Movie) => plural(oscarsOf(m), "Oscar")],
  ] as const;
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
