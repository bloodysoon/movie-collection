import { useState, type CSSProperties } from "react";
import { posterUrl } from "~/lib/poster";
import { cx, hueOf } from "~/lib/util";

interface PosterProps {
  src?: string | null;
  title: string;
  /** Rendered width in CSS pixels; decides which size to download. */
  width: number;
  className?: string;
  eager?: boolean;
  /** Draw this smaller version underneath while the sharp one loads. */
  previewWidth?: number;
}

export function Poster({ src, title, width, className, eager, previewWidth }: PosterProps) {
  const url = posterUrl(src, width);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const preview = previewWidth ? posterUrl(src, previewWidth) : null;

  if (!url || broken === url) {
    return (
      <div className={cx("poster poster-blank", className)} style={{ "--hue": hueOf(title) } as CSSProperties}>
        <span>{title || "Untitled"}</span>
      </div>
    );
  }
  return (
    <div className={cx("poster", className)}>
      {preview && preview !== url && <img src={preview} alt="" className="is-loaded" draggable={false} />}
      <img
        key={url}
        src={url}
        alt=""
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        draggable={false}
        className={cx(loaded === url && "is-loaded")}
        // Already cached images are complete before React attaches onLoad.
        ref={(img) => { if (img?.complete && img.naturalWidth > 0) setLoaded(url); }}
        onLoad={() => setLoaded(url)}
        onError={() => setBroken(url)}
      />
    </div>
  );
}
