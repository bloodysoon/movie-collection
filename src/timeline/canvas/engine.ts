import { dayNumber, today } from "../dates";
import { PATHS } from "../icons";
import { hueOf, resized } from "../poster";
import type { Movie } from "@/types/movie";
import type { Item } from "../types";

/* What the map and the wall share: posters on canvas, smooth re-flow, pointer input. */

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const smooth = (v: number, a: number, b: number) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

/** Centre x, centre y, width, height, opacity. */
export type Place = [x: number, y: number, w: number, h: number, alpha: number];
export type Placed = [item: Item, place: Place];

export type Level = 0 | 1 | 2 | 3 | 4;
export const LEVELS: ReadonlyArray<[Level, string]> = [[4, "All"], [3, "Year"], [2, "Month"], [1, "Week"], [0, "Day"]];

export interface Range { label: string; from: number; to: number }
export interface Spot { level: Level; day: number }

export interface Scene {
  level: Level;
  /** Returns true while something is still moving. */
  draw(now: number, dt: number): boolean;
  changed(): void;
  resized(): void;
  hit(x: number, y: number): Item | null;
  tap(x: number, y: number, item: Item | null): boolean;
  wheel(dx: number, dy: number, x: number, y: number, pinch: boolean, shift: boolean): void;
  pinch(k: number, x: number, y: number): void;
  grab(x: number, y: number): void;
  drag(dx: number, dy: number, x: number, y: number): void;
  drop(vx: number, vy: number, tapped: boolean): void;
  go(level: Level, day?: number): void;
  zoom(direction: 1 | -1): void;
  all(): void;
  step(direction: 1 | -1): void;
  /** Bring one item into view, for the keyboard. */
  reveal(item: Item): void;
  /** The day the eye is on. */
  focus(): number;
  range(): Range;
}

export interface Colors { bg: string; label: string; label2: string; label3: string; line: string; soft: string; accent: string; ink: string; dark: boolean }

/* ── Posters: only the size that is needed, and never more than a few downloads at once ── */

const BUCKETS = [12, 24, 44, 84, 168, 336];
const SPRITE_BYTES = 110_000_000, SHEET = 1024, DOWNLOADS = 16;
interface Art { small?: HTMLImageElement; medium?: HTMLImageElement; large?: HTMLImageElement; asked: Set<number>; missing: boolean; failed: number; tone?: CanvasPattern | string; toneDark?: boolean }
interface Sprite { canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number; pad: number; bytes: number; used: number }

class Posters {
  /** Goes up whenever a poster arrives. */
  version = 0;
  budget = 0;
  frame = 0;
  private art = new Map<number, Art & { src: string | null }>();
  private sprites = new Map<string, Sprite>();
  private bytes = 0;
  private sheets = new Map<number, HTMLCanvasElement>(); private placed = new Map<number, number>();
  private shelves = new Map<string, { canvas: HTMLCanvasElement; x: number; y: number }>();
  private queue: Array<() => void> = [];
  private busy = 0;
  readonly listeners = new Set<() => void>();
  private wake() { this.listeners.forEach((l) => l()); }

  private get(movie: Movie) {
    const src = movie.poster ?? null;
    let a = this.art.get(movie.id);
    if (!a || a.src !== src) {
      if (a) this.dropSprites(movie.id);
      this.art.set(movie.id, a = { src, asked: new Set(), missing: !resized(src, 84), failed: 0 });
    }
    return a;
  }

  private load(movie: Movie, a: Art, width: number) {
    if (a.asked.has(width) || a.missing) return;
    a.asked.add(width);
    this.queue.push(() => {
      const image = new Image(), url = resized(movie.poster, width)!;
      const done = () => { this.busy--; this.next(); this.version++; this.wake(); };
      image.decoding = "async";
      image.onload = () => {
        if (width === 84) a.small = image; else if (width === 220) a.medium = image; else a.large = image;
        delete a.tone;
        this.dropSprites(movie.id, width === 84 ? 0 : 84);
        done();
      };
      image.onerror = () => { if (width === 84) a.missing = true; done(); };
      image.src = url;
    });
    this.next();
  }
  private next() {
    // The most recently asked for is what is being looked at now
    while (this.busy < DOWNLOADS && this.queue.length) { this.busy++; this.queue.pop()!(); }
  }
  private dropSprites(id: number, from = 0) {
    for (const b of BUCKETS) if (b >= from) this.forget(`${id}:${b}`);
  }
  private forget(key: string) { const s = this.sprites.get(key); if (s) { this.bytes -= s.bytes; this.sprites.delete(key); } }

  private image(movie: Movie, a: Art, need: number) {
    this.load(movie, a, 84);
    if (need > 84) this.load(movie, a, need > 200 ? 400 : 220);
    return need > 200 ? a.large ?? a.medium ?? a.small : need > 84 ? a.medium ?? a.large ?? a.small : a.small ?? a.medium;
  }

  sprite(movie: Movie, px: number, font: string): Sprite | null {
    const a = this.get(movie), bucket = BUCKETS.find((b) => b >= px * 0.92) ?? 336;
    const have = this.sprites.get(`${movie.id}:${bucket}`);
    if (have) { have.used = this.frame; return have; }
    const made = this.make(movie, a, bucket, font);
    if (made) return made;
    for (const b of [84, 44, 24, 168, 12, 336]) { const s = this.sprites.get(`${movie.id}:${b}`); if (s) { s.used = this.frame; return s; } }
    return null;
  }

  private make(movie: Movie, a: Art, b: number, font: string): Sprite | null {
    const image = a.missing ? undefined : this.image(movie, a, b);
    if (!a.missing && !image) return null;
    if (this.budget <= 0) { this.wake(); return null; }
    this.budget--;
    const w = b, h = b * 1.5, pad = b >= 44 ? Math.round(b * 0.16) : 0, r = b * 0.05, key = `${movie.id}:${b}`;
    const spot = b < 44 ? this.shelf(key, b) : null, canvas = spot?.canvas ?? document.createElement("canvas");
    if (!spot) { canvas.width = w + pad * 2; canvas.height = h + pad * 2; }
    const g = canvas.getContext("2d")!;
    g.save();
    if (spot) { g.translate(spot.x, spot.y); g.clearRect(0, 0, w, h); }
    const outline = (inset = 0) => { g.beginPath(); g.roundRect(pad + inset, pad + inset, w - inset * 2, h - inset * 2, r); };
    if (pad) { g.save(); g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = pad * 0.8; g.shadowOffsetY = pad * 0.3; outline(); g.fillStyle = "#222"; g.fill(); g.restore(); }
    g.save(); outline(); g.clip();
    if (image) {
      // Fill the frame without stretching, whatever the shape of the artwork
      const k = Math.max(w / image.naturalWidth, h / image.naturalHeight), iw = image.naturalWidth * k, ih = image.naturalHeight * k;
      g.imageSmoothingQuality = "high"; g.drawImage(image, pad + (w - iw) / 2, pad + (h - ih) / 2, iw, ih);
    } else {
      g.fillStyle = `hsl(${hueOf(movie.title)} 24% 30%)`; g.fillRect(pad, pad, w, h);
      if (b >= 44) {
        g.fillStyle = "rgba(255,255,255,.9)"; g.font = `650 ${b * 0.125}px ${font}`;
        wrap(g, movie.title, w * 0.8, 5).forEach((l, i) => g.fillText(l, pad + w * 0.1, pad + b * 0.22 + i * b * 0.16));
      }
    }
    g.restore();
    if (b >= 44) { g.strokeStyle = "rgba(255,255,255,.14)"; g.lineWidth = Math.max(1, b / 160); outline(0.5); g.stroke(); }
    g.restore();
    const sprite: Sprite = { canvas, x: spot?.x ?? 0, y: spot?.y ?? 0, w: w + pad * 2, h: h + pad * 2, pad: pad / b, bytes: spot ? 0 : canvas.width * canvas.height * 4, used: this.frame };
    this.sprites.set(key, sprite); this.bytes += sprite.bytes;
    if (this.bytes > SPRITE_BYTES) this.trim();
    return sprite;
  }
  /** Small posters share a few large sheets: thousands from one picture draw far faster than from a picture each. */
  private shelf(key: string, b: number) {
    const have = this.shelves.get(key);
    if (have) return have;
    const cols = Math.floor(SHEET / (b + 2)), rows = Math.floor(SHEET / (b * 1.5 + 2)), n = this.placed.get(b) ?? 0, at = n % (cols * rows);
    let canvas = this.sheets.get(b);
    if (!canvas || !at) { canvas = document.createElement("canvas"); canvas.width = canvas.height = SHEET; this.sheets.set(b, canvas); }
    const spot = { canvas, x: (at % cols) * (b + 2) + 1, y: Math.floor(at / cols) * (b * 1.5 + 2) + 1 };
    this.placed.set(b, n + 1); this.shelves.set(key, spot);
    return spot;
  }
  private trim() {
    const old = [...this.sprites].filter(([, s]) => s.used < this.frame - 2).sort((a, b) => a[1].used - b[1].used);
    for (const [key] of old) { if (this.bytes < SPRITE_BYTES * 0.75) break; this.forget(key); }
  }

  /** The poster's own colour. A pattern, because pixels of another site's image can be drawn but not read. */
  tone(g: CanvasRenderingContext2D, movie: Movie, dark: boolean): CanvasPattern | string {
    const a = this.get(movie);
    if (a.tone && a.toneDark === dark) return a.tone;
    const image = a.small ?? a.medium ?? a.large;
    if (!image) return a.missing ? `hsl(${hueOf(movie.title)} 24% ${dark ? 44 : 40}%)` : dark ? "rgba(255,255,255,.12)" : "rgba(0,0,0,.12)";
    const dot = document.createElement("canvas"); dot.width = dot.height = 1;
    const d = dot.getContext("2d")!; d.imageSmoothingQuality = "high";
    if ("filter" in d) d.filter = dark ? "saturate(2.2) brightness(1.5)" : "saturate(2.2) brightness(1.1)";
    d.drawImage(image, 0, 0, 1, 1);
    d.filter = "none"; d.fillStyle = dark ? "rgba(255,255,255,.16)" : "rgba(0,0,0,.08)"; d.fillRect(0, 0, 1, 1);
    a.toneDark = dark;
    return (a.tone = g.createPattern(dot, "repeat") ?? "#777");
  }
}
export const posters = new Posters();

/* ── Text ── */

export function wrap(g: CanvasRenderingContext2D, text: string, width: number, max: number) {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > width) { out.push(line); line = word; } else line = next;
  }
  out.push(line);
  if (out.length > max) { out.length = max; out[max - 1] += "…"; }
  return out;
}
const cuts = new Map<string, string>();
export function cut(g: CanvasRenderingContext2D, text: string, width: number) {
  const key = `${g.font}|${width.toFixed(0)}|${text}`, have = cuts.get(key);
  if (have !== undefined) return have;
  let s = text;
  if (g.measureText(s).width > width) {
    let a = 0, b = s.length;
    while (a < b) { const m = (a + b + 1) >> 1; if (g.measureText(`${s.slice(0, m).trimEnd()}…`).width <= width) a = m; else b = m - 1; }
    s = `${s.slice(0, a).trimEnd()}…`;
  }
  if (cuts.size > 6000) cuts.clear();
  cuts.set(key, s);
  return s;
}

/* ── One poster ── */

const ARROW = typeof Path2D === "undefined" ? null : new Path2D(PATHS.again);

export function tile(v: Surface, item: Item, place: Place, episodes = item.eps) {
  const { g } = v;
  let [, , w, h] = place;
  const [cx, cy, , , a] = place;
  if (a <= 0.01 || w <= 0) return;
  if (item === v.hover || item === v.selected) { const k = w > 60 ? 1.06 : 1.25; w *= k; h *= k; }
  const alpha = Math.min(1, a), x = cx - w / 2, y = cy - h / 2;
  g.globalAlpha = alpha;
  if (episodes > 1 && w >= 24) {
    g.fillStyle = posters.tone(g, item.movie, v.c.dark);
    for (const k of [2, 1]) { g.globalAlpha = alpha * (k === 2 ? 0.35 : 0.65); g.beginPath(); g.roundRect(x + w * 0.06 * k, y - w * 0.045 * k, w - w * 0.12 * k, h * 0.5, w * 0.05); g.fill(); }
    g.globalAlpha = alpha;
  }
  const s = posters.sprite(item.movie, w * v.dpr, v.font);
  if (s) { const p = s.pad * w, q = p * (h / (w * 1.5)); g.drawImage(s.canvas, s.x, s.y, s.w, s.h, x - p, y - q, w + 2 * p, h + 2 * q); }
  else { g.fillStyle = v.c.soft; g.beginPath(); g.roundRect(x, y, w, h, w * 0.05); g.fill(); }
  if (w >= 34) {
    if (episodes > 1) pill(v, cx + w / 2 - 4, cy + h / 2 - 4, `${episodes} ep`, w);
    if (item.again) again(v, x + Math.max(9, w * 0.12), cy + h / 2 - Math.max(9, w * 0.12), clamp(w * 0.1, 7, 12));
  }
  if (item === v.selected) { g.strokeStyle = v.c.accent; g.lineWidth = 2; g.beginPath(); g.roundRect(x - 3, y - 3, w + 6, h + 6, w * 0.05 + 3); g.stroke(); }
  g.globalAlpha = 1;
}

/** Bottom right corner at x, y; or top right when `hot`. */
export function pill(v: Surface, x: number, y: number, text: string, w = 99, hot = false) {
  const { g } = v, size = w < 60 ? 9.5 : 11;
  g.font = `650 ${size}px ${v.font}`;
  const tw = g.measureText(text).width + size, th = size * 1.65;
  if (tw > w - 4 && !hot) return;
  const left = x - tw, top = hot ? y : y - th;
  g.fillStyle = hot ? v.c.accent : "rgba(0,0,0,.74)"; g.beginPath(); g.roundRect(left, top, tw, th, th / 2); g.fill();
  g.fillStyle = hot ? (v.c.dark ? "#1b1204" : "#fff") : "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, left + tw / 2, top + th / 2 + 0.5);
  g.textAlign = "left"; g.textBaseline = "alphabetic";
}
/** "Seen before": a small turning arrow */
function again(v: Surface, x: number, y: number, r: number) {
  const { g } = v;
  g.fillStyle = "rgba(0,0,0,.74)"; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  g.save(); g.translate(x - r * 0.66, y - r * 0.66); g.scale((r * 1.32) / 256, (r * 1.32) / 256); g.fillStyle = "#ffc466"; if (ARROW) g.fill(ARROW); g.restore();
}

/* ── Re-flow: whenever the arrangement changes, every poster travels from where it was ── */

export class Flow {
  shown = new Map<Item, Place>();
  busy = false;
  since = 0;
  private from = new Map<Item, Place>();
  private rest = new Map<Item, Place>();
  private key: string | null = null;
  constructor(private v: Surface) {}

  /** `locate` finds items that have just moved out of view; `enter` is the offset a new one starts from. */
  run(key: string, list: Placed[], now: number, locate: (item: Item) => Place | null | undefined, enter?: (place: Place) => Place): Placed[] {
    const { W, H } = this.v;
    // Thousands at once: the eye could not follow them anyway
    if (list.length > 3000 || this.v.calm) return this.settle(key, list);
    let first = false;
    if (key !== this.key) {
      first = true;
      this.from = new Map([...this.shown].filter(([, s]) => s[0] > -s[2] && s[0] < W + s[2] && s[1] > -s[3] && s[1] < H + s[3]).slice(0, 1500));
      this.rest = new Map(); this.key = key; this.since = now;
    }
    const t = ((now - this.since) / 1000) * 7.5, k = t > 9 ? 0 : Math.exp(-t) * (1 + t);
    this.busy = k > 0.002;
    if (!this.busy) return this.settle(key, list);
    const shown = new Map<Item, Place>(), out: Placed[] = [];
    const put = (item: Item, s: Place) => {
      if (first) { const f = this.from.get(item); this.rest.set(item, f ? (s.map((x, i) => f[i] - x) as Place) : enter ? enter(s) : [0, 0, -s[2] * 0.3, -s[3] * 0.3, -1]); }
      const r = this.rest.get(item), at = r ? (s.map((x, i) => x + r[i] * k) as Place) : s;
      shown.set(item, at); out.push([item, at]);
    };
    const inList = new Set(list.map(([item]) => item));
    for (const [item, f] of this.from) {
      if (inList.has(item)) continue;
      const s = locate(item);
      if (s) put(item, s); else out.push([item, [f[0], f[1], f[2], f[3], f[4] * k]]);
    }
    for (const [item, s] of list) put(item, s);
    this.shown = shown;
    return out;
  }
  private settle(key: string, list: Placed[]) {
    if (key !== this.key) { this.key = key; this.since = -1e9; }
    this.busy = false; this.from.clear(); this.rest.clear(); this.shown = new Map(list);
    return list;
  }
  hit(x: number, y: number) {
    let best: Item | null = null;
    for (const [item, [cx, cy, w, h, a]] of this.shown) {
      const slack = w < 8 ? 1 : 0;
      if (a >= 0.5 && Math.abs(x - cx) <= w / 2 + slack && Math.abs(y - cy) <= h / 2 + slack) best = item;
    }
    return best;
  }
}

/* ── The drawing surface ── */

export interface Hooks {
  hover(item: Item | null, x: number, y: number): void;
  open(item: Item): void;
  /** After every frame. */
  moved(): void;
  calm(): boolean;
}

export class Surface {
  g: CanvasRenderingContext2D;
  W = 0; H = 0; dpr = 1; phone = false; calm = false;
  font = "sans-serif";
  /** Space at the edges, the same as everywhere else on the page. */
  gutter = 24;
  c: Colors = { bg: "#111", label: "#fff", label2: "#bbb", label3: "#888", line: "#333", soft: "#222", accent: "#fb4", ink: "#fb4", dark: true };
  items: Item[] = [];
  hover: Item | null = null;
  selected: Item | null = null;
  scene: Scene | null = null;
  today = dayNumber(today());
  /** Now, as a day number with the time as a fraction. */
  now = 0;
  private frame: number | undefined;
  private last = 0;
  private clean: Array<() => void> = [];
  private films: number[] = [];
  private episodes: number[] = [];

  constructor(readonly el: HTMLCanvasElement, private hooks: Hooks) {
    this.g = el.getContext("2d")!;
    const wake = () => this.wake(), observer = new ResizeObserver(() => this.size());
    posters.listeners.add(wake); observer.observe(el.parentElement!);
    const tick = setInterval(wake, 60_000);
    this.clean.push(() => { posters.listeners.delete(wake); observer.disconnect(); clearInterval(tick); if (this.frame) cancelAnimationFrame(this.frame); });
    this.input(); this.recolor(); this.size();
  }
  destroy() { this.clean.forEach((f) => f()); this.scene = null; }

  /** Take the colours the page has right now. */
  recolor() {
    const probe = document.createElement("span");
    probe.style.display = "none";
    this.el.parentElement!.append(probe);
    const read = (name: string) => { probe.style.color = `var(--ct-${name})`; return getComputedStyle(probe).color; };
    const bg = read("bg"), [r = 0, g = 0, b = 0] = (bg.match(/[\d.]+/g) ?? []).map(Number);
    this.c = { bg, label: read("label"), label2: read("label-2"), label3: read("label-3"), line: read("line"), soft: read("fill"), accent: read("accent-fill"), ink: read("accent"), dark: r * 0.3 + g * 0.59 + b * 0.11 < (bg.startsWith("color(") ? 0.5 : 128) };
    const style = getComputedStyle(this.el), gutter = parseFloat(style.getPropertyValue("--ct-gutter")) || 24;
    this.font = style.fontFamily;
    if (gutter !== this.gutter) { this.gutter = gutter; this.scene?.resized(); }
    probe.remove();
    this.wake();
  }
  size() {
    const box = this.el.parentElement!.getBoundingClientRect();
    if (box.width < 40 || box.height < 40) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.W = box.width; this.H = box.height; this.phone = box.width < 560;
    this.gutter = parseFloat(getComputedStyle(this.el).getPropertyValue("--ct-gutter")) || 24;
    this.el.width = Math.round(box.width * this.dpr); this.el.height = Math.round(box.height * this.dpr);
    this.scene?.resized();
    this.draw(performance.now());
  }
  set(items: Item[]) {
    this.items = items;
    this.films = [0]; this.episodes = [0];
    for (const i of items) { this.films.push(this.films.at(-1)! + (i.eps ? 0 : 1)); this.episodes.push(this.episodes.at(-1)! + i.eps); }
    const keep = (item: Item | null) => (item && items.find((i) => i.key === item.key)) ?? null;
    this.hover = null; this.selected = keep(this.selected);
    this.scene?.changed();
    this.wake();
  }
  use(scene: Scene) { this.scene = scene; this.wake(); }
  wake() { this.frame ??= requestAnimationFrame((n) => { this.frame = undefined; this.draw(n); }); }

  /** Index of the first item on or after this day number. */
  indexOf(at: number) {
    let lo = 0, hi = this.items.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.items[m].d < at) lo = m + 1; else hi = m; }
    return lo;
  }
  /** Both days included. */
  tally(from: number, to: number) {
    const a = this.indexOf(from), b = Math.max(a, this.indexOf(to + 1));
    return { viewings: this.films[b] - this.films[a], episodes: this.episodes[b] - this.episodes[a] };
  }

  private draw(now: number) {
    if (!this.scene || !this.W) return;
    const clockNow = new Date();
    this.today = dayNumber(today()); this.now = this.today + (clockNow.getHours() * 60 + clockNow.getMinutes()) / 1440;
    this.calm = this.hooks.calm();
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000 || 0.016);
    this.last = now; posters.budget = 26; posters.frame++;
    const { g } = this;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.W, this.H);
    g.textBaseline = "alphabetic"; g.textAlign = "left"; g.globalAlpha = 1;
    if (this.scene.draw(now, dt)) this.wake(); else this.last = 0;
    this.hooks.moved();
  }

  private input() {
    const { el } = this, points = new Map<number, [number, number]>();
    let start: [number, number] = [0, 0], moved = 0, spread = 0, pinched = false, trail: Array<[number, number, number]> = [];
    const at = (e: MouseEvent): [number, number] => { const b = el.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    const listen = <K extends keyof HTMLElementEventMap>(type: K, act: (e: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions) => {
      el.addEventListener(type, act, options); this.clean.push(() => el.removeEventListener(type, act, options));
    };
    const hover = (item: Item | null, x = 0, y = 0) => { if (item !== this.hover) { this.hover = item; this.wake(); } this.hooks.hover(item, x, y); };
    const two = () => { const [a, b] = [...points.values()]; return { gap: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };

    listen("wheel", (e) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 32 : 1;
      this.scene?.wheel(e.deltaX * unit, e.deltaY * unit, ...at(e), e.ctrlKey || e.metaKey, e.shiftKey);
      hover(null); this.wake();
    }, { passive: false });
    listen("pointerdown", (e) => {
      if (e.button) return;
      el.setPointerCapture(e.pointerId); points.set(e.pointerId, at(e));
      if (points.size === 2) { spread = two().gap; pinched = true; return; }
      start = at(e); moved = 0; pinched = false; trail = [[...start, e.timeStamp]];
      this.scene?.grab(...start);
    });
    listen("pointermove", (e) => {
      const [x, y] = at(e), before = points.get(e.pointerId);
      if (!before) { const item = this.scene?.hit(x, y) ?? null; el.style.cursor = item ? "pointer" : ""; hover(item, x, y); return; }
      points.set(e.pointerId, [x, y]);
      if (points.size === 2 && spread) { const p = two(); this.scene?.pinch(p.gap / spread, p.x, p.y); spread = p.gap; this.wake(); return; }
      moved = Math.max(moved, Math.hypot(x - start[0], y - start[1]));
      if (moved < 4) return;
      el.style.cursor = "grabbing"; trail.push([x, y, e.timeStamp]); if (trail.length > 6) trail.shift();
      hover(null); this.scene?.drag(x - before[0], y - before[1], x, y); this.wake();
    });
    const up = (e: PointerEvent) => {
      if (!points.delete(e.pointerId)) return;
      const [x, y] = at(e);
      el.style.cursor = "";
      if (points.size) { spread = 0; return; }
      if (pinched) { spread = 0; this.scene?.drop(0, 0, false); return; }
      if (moved < 4 && e.type === "pointerup") {
        const item = this.scene?.hit(x, y) ?? null;
        this.scene?.drop(0, 0, true);
        if (!this.scene?.tap(x, y, item) && item) this.hooks.open(item);
      } else {
        const a = trail[0], dt = (e.timeStamp - a[2]) / 1000 || 1, live = e.timeStamp - trail[trail.length - 1][2] < 60 && !this.calm;
        this.scene?.drop(live ? (x - a[0]) / dt : 0, live ? (y - a[1]) / dt : 0, false);
      }
      this.wake();
    };
    listen("pointerup", up); listen("pointercancel", up);
    listen("pointerleave", () => hover(null));
  }
}
/** Parts of one saga share their first words; where only one line fits, show what sets this one apart. */
export const own = (g: CanvasRenderingContext2D, title: string, width: number) => {
  const at = title.indexOf(": ");
  return at > 3 && g.measureText(title).width > width ? title.slice(at + 2) : title;
};
