import { memo, useRef, type MouseEvent, type PointerEvent } from "react";
import { CheckCircle, DotsThree, Heart, PauseCircle, PlayCircle, Star, ThumbsDown, ThumbsUp } from "@phosphor-icons/react";
import { useWatchLog } from "@/timeline";
import type { Movie } from "@/types/movie";
import { Poster } from "~/components/Poster";
import { reducedMotion } from "~/lib/motion";
import { cx } from "~/lib/util";
import { go } from "~/state/nav";
import { scoreOf, useLibrary } from "~/state/library";
import { ambient, movieMenu } from "~/state/ui";


interface PosterCardProps {
  movie: Movie;
  width: number;
  /** Unique per shelf, so a film can appear twice on one screen. */
  place: string;
  /** Rest the pointer on a poster and the room takes its colour. */
  lightsRoom?: boolean;
}

export const PosterCard = memo(function PosterCard({ movie, width, place, lightsRoom }: PosterCardProps) {
  const { update } = useLibrary();
  const status = useWatchLog().statusOf(movie);
  const card = useRef<HTMLDivElement>(null);
  const dwell = useRef<ReturnType<typeof setTimeout>>(undefined);
  const origin = `${place}:${movie.id}`;
  const score = scoreOf(movie);

  const tilt = (event: PointerEvent) => {
    const element = card.current;
    if (!element || event.pointerType !== "mouse" || reducedMotion()) return;
    const box = element.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    element.style.setProperty("--tilt-x", `${(0.5 - y) * 11}deg`);
    element.style.setProperty("--tilt-y", `${(x - 0.5) * 13}deg`);
    element.style.setProperty("--glare-x", `${x * 100}%`);
    element.style.setProperty("--glare-y", `${y * 100}%`);
  };

  const enter = () => {
    if (lightsRoom) dwell.current = setTimeout(() => ambient.set(movie.poster ?? null), 350);
  };
  const leave = () => {
    clearTimeout(dwell.current);
    card.current?.style.setProperty("--tilt-x", "0deg");
    card.current?.style.setProperty("--tilt-y", "0deg");
  };

  const openMenu = (event: MouseEvent) => {
    event.preventDefault();
    if (event.type === "contextmenu") {
      movieMenu.set({ id: movie.id, origin, anchor: { x: event.clientX, y: event.clientY, align: "start" } });
    } else {
      const box = event.currentTarget.getBoundingClientRect();
      movieMenu.set({ id: movie.id, origin, anchor: { x: box.right, y: box.bottom + 6, align: "end" } });
    }
  };

  return (
    <div className="card" data-id={movie.id} onPointerEnter={enter} onPointerLeave={leave} onContextMenu={openMenu}>
      <div className="card-stage" ref={card} data-poster={origin} onPointerMove={tilt}>
        <button
          type="button"
          className="card-open"
          aria-label={[movie.title, movie.year].filter(Boolean).join(", ")}
          onClick={() => { leave(); go({ page: "movie", id: movie.id, origin }); }}
        >
          <Poster src={movie.poster} title={movie.title} width={width} />
        </button>
        <div className="card-glare" aria-hidden />
        <div className="card-actions">
          <button
            type="button"
            className={cx("glass-button", movie.is_favorite && "is-favorite")}
            aria-label={movie.is_favorite ? `Remove ${movie.title} from Favorites` : `Add ${movie.title} to Favorites`}
            aria-pressed={movie.is_favorite}
            onClick={() => void update(movie.id, { is_favorite: !movie.is_favorite })}
          >
            <Heart weight={movie.is_favorite ? "fill" : "bold"} />
          </button>
          <button type="button" className="glass-button" aria-label={`More actions for ${movie.title}`} aria-haspopup="menu" onClick={openMenu}>
            <DotsThree weight="bold" />
          </button>
        </div>
      </div>
      <div className="card-label">
        <p className="card-title">{movie.title}</p>
        <p className="card-meta">
          {movie.year && <span>{movie.year}</span>}
          {score !== null && <span className="score"><Star weight="fill" />{score.toFixed(1)}</span>}
          <span className="card-flags">
            {movie.is_favorite && <Heart weight="fill" className="tone-favorite" aria-label="Favorite" />}
            {movie.liked === true && <ThumbsUp weight="fill" aria-label="Liked" />}
            {movie.liked === false && <ThumbsDown weight="fill" aria-label="Disliked" />}
            {(status === "watching" || status === "rewatching") && <PlayCircle weight="fill" className="tone-accent" aria-label="Watching" />}
            {status === "on_hold" && <PauseCircle weight="fill" aria-label="On hold" />}
            {movie.status === "watched" && <CheckCircle weight="fill" className="tone-watched" aria-label="Watched" />}
          </span>
        </p>
      </div>
    </div>
  );
});
