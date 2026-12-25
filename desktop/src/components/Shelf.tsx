import { useEffect, useRef, useState, type ReactNode } from "react";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";

export function Shelf({ title, onSeeAll, children }: { title: string; onSeeAll?: () => void; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const check = () => {
    const el = track.current;
    if (!el) return;
    const start = el.scrollLeft < 8;
    const end = el.scrollLeft > el.scrollWidth - el.clientWidth - 8;
    setEdges((e) => (e.start === start && e.end === end ? e : { start, end }));
  };
  useEffect(() => {
    check();
    const observer = new ResizeObserver(check);
    observer.observe(track.current!);
    return () => observer.disconnect();
  }, [children]);

  const page = (direction: 1 | -1) =>
    track.current?.scrollBy({ left: direction * (track.current.clientWidth - 340), behavior: "smooth" });

  return (
    <section className="shelf">
      <header className="shelf-header">
        {onSeeAll
          ? <button type="button" onClick={onSeeAll}><h2>{title}</h2><CaretRight weight="bold" aria-label="See all" /></button>
          : <h2>{title}</h2>}
      </header>
      <div className="shelf-body">
        <div className="shelf-track" ref={track} onScroll={check}>{children}</div>
        <button type="button" className="shelf-arrow is-left" hidden={edges.start} aria-label={`Scroll ${title} back`} onClick={() => page(-1)}><CaretLeft weight="bold" /></button>
        <button type="button" className="shelf-arrow is-right" hidden={edges.end} aria-label={`Scroll ${title} forward`} onClick={() => page(1)}><CaretRight weight="bold" /></button>
      </div>
    </section>
  );
}
