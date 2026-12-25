import { useEffect, useRef, useState } from "react";
import { posterUrl } from "~/lib/poster";
import { ambient } from "~/state/ui";

/**
 * The room light. The poster is blurred once into a small canvas and then
 * stretched over the window, so it costs nothing while you scroll.
 */
function Light({ src, onReady }: { src: string; onReady: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [lit, setLit] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      const context = canvas.current?.getContext("2d");
      if (cancelled || !context) return;
      context.filter = "blur(11px) saturate(1.5)";
      const height = (128 * image.height) / image.width;
      context.drawImage(image, -16, (72 - height) / 2.6, 128, height);
      requestAnimationFrame(() => setLit(true));
      setTimeout(onReady, 1300);
    };
    image.src = src;
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  return <canvas ref={canvas} width={96} height={60} className={lit ? "is-lit" : ""} />;
}

/** A whisper of grain keeps the long gradients from showing steps. */
const grain = (() => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 160, height: 160 });
  const context = canvas.getContext("2d")!;
  const pixels = context.createImageData(160, 160);
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data.fill(Math.random() < 0.5 ? 0 : 255, i, i + 3);
    pixels.data[i + 3] = Math.random() * 5;
  }
  context.putImageData(pixels, 0, 0);
  return `url(${canvas.toDataURL()})`;
})();

export function Ambient() {
  const source = posterUrl(ambient.use(), 40);
  const [layers, setLayers] = useState<string[]>([]);
  const current = source ?? "";
  if (layers[layers.length - 1] !== current) setLayers([...layers.filter((l) => l !== current).slice(-1), current]);

  return (
    <div className="ambient" aria-hidden data-off={!source || undefined}>
      {layers.filter(Boolean).map((src) => (
        <Light key={src} src={src} onReady={() => setLayers((list) => (list[list.length - 1] === src ? [src] : list))} />
      ))}
      <div className="grain" style={{ backgroundImage: grain }} />
    </div>
  );
}
