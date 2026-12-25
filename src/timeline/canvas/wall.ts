import { clock, fromNumber, longDay, MONTHS, numberOf, span, WEEKDAYS } from "../dates";
import { brief, shortWhat, shortWhen, splitNames, tallyOf, whatOf, whenOf } from "../history";
import type { Item } from "../types";
import { clamp, cut, Flow, smooth, tile, wrap, type Level, type Place, type Placed, type Range, type Scene, type Surface } from "./engine";

/* Timeline. A wall of posters, newest first. Zooming changes how large they are and how they are grouped. */

interface Head { y: number; end: number; title: string; sub: string; brief: string[] }
interface Layout { pos: Map<Item, Place>; order: Placed[]; heads: Head[]; rows: Array<{ x: number; y: number; title: string; today: boolean }>; height: number; w: number; h: number; text: number }

const weekStart = (d: number) => d - ((((d + 3) % 7) + 7) % 7);
const shortDay = (d: number) => `${WEEKDAYS[(((d + 3) % 7) + 7) % 7].slice(0, 3)} ${fromNumber(d).getUTCDate()}`;
const dayMonth = (d: number) => `${fromNumber(d).getUTCDate()} ${MONTHS[fromNumber(d).getUTCMonth()].slice(0, 3)}`;

export class Wall implements Scene {
  level: Level = 2;
  y = 0;
  private to = 0;
  private flow: Flow;
  private velocity = 0;
  private layouts = new Map<Level, Layout>();
  private edition = 0;
  private turned = 0; private quiet = 0; private squeeze = 1;
  private rail = false;
  private years: number[] = [];

  constructor(private v: Surface) { this.flow = new Flow(v); this.changed(); }

  changed() {
    this.edition++; this.layouts.clear();
    this.years = [...new Set(this.v.items.map((i) => i.year))].reverse();
    this.bound();
  }
  resized() {
    // The same film stays where the eye is, although everything around it wraps differently
    const keep = this.layouts.size ? this.nearest() : null;
    this.edition++; this.layouts.clear();
    if (keep && this.y > 30) { const s = this.layout.pos.get(keep); if (s) this.y = this.to = s[1] - this.layout.h / 2 - 60; }
    this.bound();
  }
  private bound() {
    if (!this.v.W) return;
    this.to = clamp(this.to, 0, this.max); this.y = clamp(this.y, 0, this.max);
  }
  private get max() { return Math.max(0, this.layout.height - this.v.H + 20); }
  private get layout() {
    let l = this.layouts.get(this.level);
    if (!l) this.layouts.set(this.level, l = this.build(this.level));
    return l;
  }

  private build(level: Level): Layout {
    const { W, phone, items, today } = this.v, crowd = items.length > 3000;
    const x0 = this.v.gutter + (phone ? 0 : [150, 150, 130, 120, 110][level]), x1 = W - (phone ? 34 : 54);
    const w = level === 4 ? (phone ? (crowd ? 7 : 17) : crowd ? 11 : 25) : level === 3 ? (phone ? 38 : 52) : level === 2 ? (phone ? 66 : 92) : level === 1 ? (phone ? 96 : 138) : phone ? 132 : 212;
    const h = w * 1.5, gap = level === 4 ? (w < 14 ? 1.5 : 3) : level === 3 ? 5 : level === 2 ? 7 : 16, text = level === 1 ? 72 : 0;
    const pos = new Map<Item, Place>(), heads: Head[] = [], rows: Layout["rows"] = [];
    const groups = new Map<number, Item[]>();
    for (let k = items.length - 1; k >= 0; k--) { const i = items[k], g = level === 4 ? i.year : level === 3 ? i.month : i.d, a = groups.get(g); if (a) a.push(i); else groups.set(g, [i]); }
    const put = (i: Item, x: number, y: number) => pos.set(i, [x + w / 2, y + h / 2, w, h, 1]);
    const say = (list: Item[]) => brief(tallyOf(list)).split(" · ");
    let y = 14;

    if (level === 1 || level === 2) {
      let x = x0, major: number | null = null, head: Head | null = null, inside: Item[] = [];
      const finish = () => { if (head) { head.end = y - 20; head.brief = say(inside); } inside = []; };
      for (const [d, list] of groups) {
        const first = list[0], big = level === 2 ? first.month : weekStart(d);
        list.reverse();
        if (big !== major) {
          if (major !== null) { y += h + text + (level === 2 ? 44 : 34); finish(); }
          major = big;
          heads.push(head = { y, end: 1e9, title: level === 2 ? MONTHS[first.month % 12] : dayMonth(big), sub: level === 2 ? String(first.year) : `Week · ${first.year}`, brief: [] });
          y += (phone ? 40 : 0) + 26; x = x0;
        }
        inside.push(...list);
        const wide = list.length * (w + gap) - gap;
        if (x > x0 && x + Math.min(wide, x1 - x0) > x1) { x = x0; y += h + text + 44; }
        rows.push({ x, y: y - 12, title: shortDay(d), today: d === today });
        for (const i of list) { if (x + w > x1 + 1) { x = x0; y += h + text + 12; } put(i, x, y); x += w + gap; }
        x += level === 2 ? 20 : 24;
      }
      y += h + text + 30; finish();
    } else if (level > 2) {
      for (const [, list] of groups) {
        const first = list[0], head: Head = { y, end: 0, title: level === 4 ? String(first.year) : MONTHS[first.month % 12], sub: level === 3 ? String(first.year) : "", brief: say(list) };
        heads.push(head);
        if (phone) y += 40;
        let x = x0;
        for (const i of list) { if (x + w > x1 + 1) { x = x0; y += h + gap; } put(i, x, y); x += w + gap; }
        y += h; head.end = y; y += level === 4 ? 26 : 30;
        if (!phone && y - head.y < 78) y = head.y + 78;
      }
    } else {
      const cols = phone ? 1 : Math.max(1, Math.floor((x1 - x0) / 470)), cw = (x1 - x0) / cols;
      for (const [d, list] of groups) {
        const date = fromNumber(d), head: Head = { y, end: 0, title: shortDay(d), sub: `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`, brief: say(list) };
        heads.push(head); list.reverse();
        if (phone) y += 42;
        list.forEach((i, k) => { const c = k % cols; if (k && !c) y += h + 26; put(i, x0 + c * cw, y); });
        y += h; head.end = y; y += 48;
      }
    }
    return { pos, order: [...pos].sort((a, b) => a[1][1] - b[1][1]), heads, rows, height: y, w, h, text };
  }

  /* ── Moving ── */

  /** The film nearest to a point keeps its place while everything around it re-flows. */
  go(level: Level, d?: number, y = this.v.H * 0.4, x = this.v.W / 2) {
    const top = d === undefined && this.y < 4 && level < this.level && y === this.v.H * 0.4;
    let keep: Item | null = null, best = 1e9;
    if (d !== undefined) { const { items } = this.v, k = this.v.indexOf(d), a = items[k - 1], b = items[k]; keep = !a ? b ?? null : !b || d - a.d < b.d - d ? a : b; }
    else for (const [i, s] of this.flow.shown) { const far = Math.hypot(s[0] - x, s[1] - y); if (far < best) { best = far; keep = i; } }
    this.level = level; this.velocity = 0;
    const s = keep && this.layout.pos.get(keep);
    if (top || (d !== undefined && keep?.d === this.v.items.at(-1)?.d)) this.to = 0; else if (s) this.to = s[1] - (d !== undefined ? this.layout.h / 2 + 60 : y);
    this.to = this.y = clamp(this.to, 0, this.max);
    this.v.wake();
  }
  zoom(direction: 1 | -1) { this.go(clamp(this.level - direction, 0, 4) as Level); }
  all() { this.go(4); this.to = this.y = 0; }
  step(direction: 1 | -1) { this.scroll(this.to - direction * this.v.H * 0.8); }
  reveal(item: Item) {
    const s = this.layout.pos.get(item);
    if (s && (s[1] - s[3] / 2 < this.to + 30 || s[1] + s[3] / 2 + this.layout.text > this.to + this.v.H - 10)) this.scroll(s[1] - this.v.H / 2);
  }
  focus() { return this.nearest()?.d ?? this.v.today; }
  private scroll(y: number) { this.to = clamp(y, 0, this.max); if (this.v.calm) this.y = this.to; this.v.wake(); }

  wheel(_dx: number, dy: number, x: number, y: number, pinch: boolean) {
    if (!pinch) { this.velocity = 0; this.scroll(this.to + dy); return; }
    const now = performance.now();
    if (now - this.quiet < 260) return;
    this.turned += dy;
    if (Math.abs(this.turned) < 30) return;
    this.go(clamp(this.level + Math.sign(this.turned), 0, 4) as Level, undefined, y, x);
    this.turned = 0; this.quiet = now;
  }
  pinch(k: number, x: number, y: number) {
    this.squeeze *= k;
    if (this.squeeze < 1.35 && this.squeeze > 0.74) return;
    this.go(clamp(this.level + (this.squeeze > 1 ? -1 : 1), 0, 4) as Level, undefined, y, x);
    this.squeeze = 1;
  }
  grab(x: number, y: number) {
    this.velocity = 0; this.to = this.y;
    this.rail = x > this.v.W - (this.v.phone ? 34 : 54) && this.years.length > 1;
    if (this.rail) this.scrub(y);
  }
  private scrub(y: number) {
    const k = clamp((y - 14) / (this.v.H - 28), 0, 0.999) * this.years.length, year = this.years[Math.floor(k)], a = this.v.indexOf(numberOf(year, 0, 1)), b = this.v.indexOf(numberOf(year + 1, 0, 1));
    const s = b > a && this.layout.pos.get(this.v.items[a + Math.floor((1 - (k % 1)) * (b - a - 1))]);
    if (s) this.scroll(s[1] - this.layout.h / 2 - 60);
  }
  drag(_dx: number, dy: number, _x: number, y: number) { if (this.rail) { this.scrub(y); return; } this.to = this.y = clamp(this.y - dy, 0, this.max); }
  drop(_vx: number, vy: number, tapped: boolean) { if (!this.rail && !tapped) this.velocity = clamp(vy, -5000, 5000); this.squeeze = 1; }
  tap(_x: number, _y: number, i: Item | null) {
    if (this.rail) return true;
    if (i && this.level === 4) { this.go(3, i.d); return true; }
    return !i;
  }
  hit(x: number, y: number) { return this.flow.hit(x, y); }

  /* ── Drawing ── */

  private firstAt(y: number) {
    const { order } = this.layout;
    let lo = 0, hi = order.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (order[m][1][1] < y) lo = m + 1; else hi = m; }
    return lo;
  }
  draw(now: number, dt: number) {
    const { v } = this, { g, c, W, H, phone, font } = v, L = this.layout;
    let moving = false;
    if (Math.abs(this.velocity) > 8) { this.to = this.y = clamp(this.y - this.velocity * dt, 0, this.max); this.velocity *= Math.exp(-dt * 3.4); moving = true; }
    else if (Math.abs(this.to - this.y) > 0.4) { this.y += (this.to - this.y) * (1 - Math.exp(-dt * 16)); moving = true; }
    else this.y = this.to;

    const at = (s: Place): Place => [s[0], s[1] - this.y, s[2], s[3], 1], list: Placed[] = [];
    for (let k = this.firstAt(this.y - L.h); k < L.order.length && L.order[k][1][1] < this.y + H + L.h; k++) list.push([L.order[k][0], at(L.order[k][1])]);
    const drawn = this.flow.run(`${this.edition}:${this.level}`, list, now, (i) => { const s = L.pos.get(i); return s && at(s); });
    const fade = this.flow.busy ? smooth(now - this.flow.since, 120, 420) : 1;
    for (const [i, s] of drawn) if (s[1] > -400 && s[1] < H + 400 && i !== v.hover && i !== v.selected) tile(v, i, s);
    for (const [i, s] of drawn) if (i === v.hover || i === v.selected) tile(v, i, s);
    if (this.level < 2) for (const [i, s] of drawn) if (s[4] > 0.95 && s[1] > -300 && s[1] < H + 300 && L.pos.has(i)) this.words(i, s, fade);

    g.globalAlpha = fade;
    for (const r of L.rows) {
      const y = r.y - this.y;
      if (y < -20 || y > H + 20) continue;
      g.font = `${r.today ? 650 : 500} ${phone ? 11 : 12}px ${font}`; g.fillStyle = r.today ? c.ink : c.label2; g.fillText(r.title, r.x, y);
    }
    const x = v.gutter;
    for (const h of L.heads) {
      const a = h.y - this.y, b = h.end - this.y;
      if (b < -10 || a > H) continue;
      g.fillStyle = c.label;
      if (phone) {
        g.font = `700 17px ${font}`; g.fillText(h.title, x, a + 20);
        const tw = g.measureText(h.title).width;
        g.fillStyle = c.label2; g.font = `450 12px ${font}`; g.fillText(cut(g, [h.sub, ...h.brief].filter(Boolean).join(" · "), W - 60 - tw), x + tw + 9, a + 20);
        continue;
      }
      // Stays in sight while its films scroll past
      const y = clamp(16, a, Math.max(a, b - 72));
      g.font = `700 ${this.level === 4 ? 26 : 20}px ${font}`; g.fillText(h.title, x, y + 20);
      g.fillStyle = c.label2; g.font = `450 12px ${font}`;
      [h.sub, ...h.brief].filter(Boolean).forEach((s, k) => g.fillText(s, x, y + 39 + k * 16));
    }
    g.globalAlpha = 1;
    this.scale();
    return moving || this.flow.busy;
  }
  private words(i: Item, s: Place, fade: number) {
    const { g, c, phone, W, font } = this.v;
    g.globalAlpha = fade;
    if (this.level === 1) {
      const w = s[2] + 6, x = s[0] - s[2] / 2;
      let y = s[1] + s[3] / 2 - 16;
      g.fillStyle = c.label; g.font = `600 12.5px ${font}`;
      for (const l of wrap(g, i.movie.title, w, 2)) { y += 16; g.fillText(cut(g, l, w), x, y + 19); }
      g.fillStyle = c.label2; g.font = `400 11.5px ${font}`; g.fillText(cut(g, shortWhat(i), w), x, y + 35);
      const stars = i.rating === null ? "" : `★ ${i.rating}`, room = stars ? w - g.measureText(stars).width - 8 : w, when = cut(g, i.start !== null && i.end !== null && i.end > i.start && !phone ? `${clock(i.start)}–${clock(i.end)}` : shortWhen(i), room);
      g.fillText(when, x, y + 50);
      if (stars) { g.fillStyle = c.ink; g.fillText(stars, when ? x + g.measureText(when).width + 8 : x, y + 50); }
      g.globalAlpha = 1;
      return;
    }
    const x = s[0] + s[2] / 2 + (phone ? 16 : 24), room = phone ? W - x - 40 : Math.min(220, W - x - 60);
    let y = s[1] - s[3] / 2 + 24;
    g.fillStyle = c.label; g.font = `700 ${phone ? 17 : 21}px ${font}`;
    for (const l of wrap(g, i.movie.title, room, 3)) { g.fillText(cut(g, l, room), x, y); y += phone ? 21 : 26; }
    g.font = `450 13px ${font}`; g.fillStyle = c.label2;
    const names = i.viewings.flatMap((v) => v.episode?.title ?? []);
    for (const l of [whatOf(i), i.eps ? names.slice(0, 2).join(", ") + (names.length > 2 ? "…" : "") : splitNames(i.movie.genre).slice(0, 2).join(", "), whenOf(i), i.eps && i.minutes ? `≈ ${span(i.minutes)}` : "", i.rating !== null ? `Rated ${i.rating}/10` : "", i.nth > 1 ? `Seen again, time ${i.nth}` : i.again && i.eps ? "Seen again" : ""]) {
      if (l) { g.fillText(cut(g, l, room), x, y + 4); y += 21; }
    }
    const note = i.viewings.find((v) => v.note)?.note;
    if (note) { g.fillStyle = c.label; g.font = `italic 450 13px ${font}`; for (const l of wrap(g, note.replace(/\s+/g, " "), room, phone ? 2 : 3)) { g.fillText(cut(g, l, room), x, y + 12); y += 18; } }
    g.globalAlpha = 1;
  }
  /** Years along the edge; drag to travel. */
  private scale() {
    const { g, c, W, H, phone, font } = this.v;
    if (this.years.length < 2) return;
    const here = this.nearest()?.year, high = (H - 28) / this.years.length, every = Math.ceil(16 / high);
    g.textAlign = "right";
    this.years.forEach((year, k) => {
      if (k % every && year !== here) return;
      // The current year pushes a neighbour aside rather than printing over it
      if (year !== here && here !== undefined && Math.abs(this.years.indexOf(here) - k) * high < 14) return;
      g.font = `${year === here ? 700 : 500} ${phone ? 10.5 : 12}px ${font}`; g.fillStyle = year === here ? c.ink : c.label3;
      g.fillText(phone ? `’${String(year).slice(2)}` : String(year), W - (phone ? 7 : 14), 14 + high * k + 12);
    });
    g.textAlign = "left";
  }
  private nearest() {
    const { order } = this.layout;
    if (!order.length) return null;
    return this.y < 30 ? this.v.items.at(-1)! : order[Math.min(order.length - 1, this.firstAt(this.y + 90))][0];
  }
  range(): Range {
    const i = this.nearest(), { items } = this.v;
    if (!i) return { label: "", from: 0, to: -1 };
    if (this.level === 4) { const a = items[0].year, b = items.at(-1)!.year; return { label: a === b ? String(a) : `${a} – ${b}`, from: items[0].d, to: items.at(-1)!.d }; }
    if (this.level === 3) return { label: String(i.year), from: numberOf(i.year, 0, 1), to: numberOf(i.year + 1, 0, 1) - 1 };
    if (this.level === 2) return { label: `${MONTHS[i.month % 12]} ${i.year}`, from: numberOf(i.year, i.month % 12, 1), to: numberOf(i.year, (i.month % 12) + 1, 1) - 1 };
    if (this.level === 1) { const a = weekStart(i.d); return { label: `${dayMonth(a)} – ${dayMonth(a + 6)} ${fromNumber(a + 6).getUTCFullYear()}`, from: a, to: a + 6 }; }
    return { label: longDay(i.d), from: i.d, to: i.d };
  }
}

