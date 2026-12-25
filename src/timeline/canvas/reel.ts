import { clock, dayOf, fromNumber, longDay, MONTHS, numberOf, WEEKDAYS } from "../dates";
import { brief, count, runs, shortWhat, shortWhen, whatOf, whenOf } from "../history";
import type { Item } from "../types";
import { clamp, cut, Flow, own, pill, posters, smooth, tile, type Level, type Place, type Placed, type Range, type Scene, type Surface } from "./engine";

/* Cinema Map. One continuous horizontal axis; height is always how much was watched. */

const STEP = 1.16, SIZES = [178, 160, 144, 130, 117, 105, 94, 85, 76, 68, 60, 53, 47, 41, 36, 31, 27, 23, 19];
/** Below this width a poster is only a dot of colour, and whole columns are drawn as one picture. */
const DOTS = 6.5;
const monthStart = (month: number) => numberOf(Math.floor(month / 12), month % 12, 1), yearStart = (year: number) => numberOf(year, 0, 1);
const weekOf = (d: number) => Math.floor((d + 3) / 7), quarterOf = (d: number) => { const x = fromNumber(d); return x.getUTCFullYear() * 4 + Math.floor(x.getUTCMonth() / 3); };
const short = (d: number) => WEEKDAYS[(((d + 3) % 7) + 7) % 7].slice(0, 3);

type Kind = "years" | "months" | "days" | "hours";
/** One month or year: which posters stand in it, bottom left first. */
interface Column { slots: Item[]; minutes: number; count: number }
/** Who stands in which lane at one zoom step. */
interface Fit { w: number; unit: number; text: number; lane: Map<Item, number>; at: Map<Item, number>; host: Map<Item, Item | null>; more: Map<Item, number>; missed: number }
interface Tower { canvas: HTMLCanvasElement; n: number; cell: number; version: number; made: number; dark: boolean }
interface Trip { p0: number; c0: number; p: number; c: number; k: number; time: number }

const NO_FIT: Fit = { w: 19, unit: 36, text: 0, lane: new Map(), at: new Map(), host: new Map(), more: new Map(), missed: 0 };
const timed = (i: Item) => i.start !== null || i.end !== null;
/** Start and end as day numbers. When only one is known, the other follows from the official running time. */
const spanOf = (i: Item) => {
  const from = i.start ?? i.end! - i.minutes, to = Math.max(from + 10, i.end ?? from + i.minutes);
  return [i.d + from / 1440, i.d + to / 1440] as const;
};

export class Reel implements Scene {
  level: Level = 4;
  /** Day number in the middle, and pixels per day. */
  c = 0; p = 0;
  private flow: Flow;
  private velocity = 0;
  private axis = 0;
  private settling = false;
  private trip: Trip | null = null;
  private goal: { t: number; x: number; p: number } | null = null;
  private mini = false;
  private first = 0; private last = 1; private full = 8;
  private months = new Map<number, Column>(); private years = new Map<number, Column>(); private days = new Map<number, Item[]>();
  private weeks = new Map<number, Item[]>(); private quarters = new Map<number, Item[]>();
  /** By item id: its slot, how many episodes that slot holds, and whether it is hidden behind an earlier one. */
  private slotM: number[] = []; private slotY: number[] = []; private epsM: number[] = []; private epsY: number[] = []; private behindM: boolean[] = []; private behindY: boolean[] = [];
  private topM = 1; private topY = 1; private topCount = 1;
  private edition = 0;
  private fits = new Map<string, Fit>(); private sizes = new Map<string, number>();
  private towers = new Map<string, Tower>();
  private kind: Kind = "years";
  private key = "";
  private quantum = 1; private room = 100; private tidy = false; private size = 0;
  private stack = { years: true, n: 1, cell: 1, gap: 1, w: 1 };

  constructor(private v: Surface) { this.flow = new Flow(v); this.changed(); }

  /* ── Data ── */

  changed() {
    const { items, today } = this.v, wasAll = this.level === 4 || !this.p;
    this.fits.clear(); this.sizes.clear(); this.towers.clear(); this.edition++;
    this.first = Math.min(items[0]?.d ?? today - 6, today - 6); this.last = Math.max(today, items.at(-1)?.d ?? today) + 1; this.full = Math.max(this.last - this.first, 8);
    this.months.clear(); this.years.clear(); this.days.clear(); this.weeks.clear(); this.quarters.clear();
    this.slotM = []; this.slotY = []; this.epsM = []; this.epsY = []; this.behindM = []; this.behindY = [];
    const push = (map: Map<number, Item[]>, k: number, i: Item) => { const a = map.get(k); if (a) a.push(i); else map.set(k, [i]); };
    const seasons = new Map<string, Item>();
    const stand = (map: Map<number, Column>, k: number, i: Item, name: string, slot: number[], eps: number[], behind: boolean[]) => {
      let column = map.get(k);
      if (!column) map.set(k, column = { slots: [], minutes: 0, count: 0 });
      column.minutes += i.minutes; column.count += i.eps || 1;
      // A season watched over a month takes one place in it, not one per evening
      const key = `${name}${k}:${i.movie.id}:${i.season}`, host = i.eps ? seasons.get(key) : undefined;
      behind[i.id] = !!host;
      if (host) { slot[i.id] = slot[host.id]; eps[host.id] += i.eps; eps[i.id] = 0; return; }
      slot[i.id] = column.slots.length; eps[i.id] = i.eps; column.slots.push(i);
      if (i.eps) seasons.set(key, i);
    };
    for (const i of items) {
      push(this.days, i.d, i); push(this.weeks, weekOf(i.d), i); push(this.quarters, i.year * 4 + Math.floor((i.month % 12) / 3), i);
      stand(this.months, i.month, i, "m", this.slotM, this.epsM, this.behindM); stand(this.years, i.year, i, "y", this.slotY, this.epsY, this.behindY);
    }
    const most = (map: Map<number, Column>, of: (c: Column) => number) => { let n = 1; for (const c of map.values()) n = Math.max(n, of(c)); return n; };
    this.topM = most(this.months, (c) => c.slots.length); this.topY = most(this.years, (c) => c.slots.length); this.topCount = most(this.months, (c) => c.count);
    if (!this.v.W) return;
    if (wasAll) this.all(true); else this.fit();
  }
  resized() {
    this.fits.clear(); this.sizes.clear(); this.towers.clear(); this.edition++;
    if (this.level === 4 || !this.p) this.all(true); else this.fit();
  }

  /* ── Camera ── */

  /** The whole history on screen; a short one can still be seen within its year. */
  private get wholeP() { return (this.v.W * 0.95) / this.full; }
  private get minP() { return Math.min(this.wholeP, this.v.W / 380); }
  private get maxP() { return this.v.W / 0.22; }
  private fit() { this.p = clamp(this.p, this.minP, this.maxP); this.c = this.bound(this.c, this.p); }
  private bound(c: number, p: number) {
    const half = this.v.W / 2 / p, pad = half * 0.5;
    return this.full * p <= this.v.W ? clamp(c, this.last - half, this.first + half) : clamp(c, this.first + half - pad, this.last - half + pad);
  }
  private X(t: number) { return this.v.W / 2 + (t - this.c) * this.p; }
  private T(x: number) { return this.c + (x - this.v.W / 2) / this.p; }

  /** Move so that `days` days fit, centred on c. */
  fly(c: number, days: number, instant = this.v.calm) {
    const p = clamp(this.v.W / days, this.minP, this.maxP);
    c = this.bound(c, p); this.velocity = 0; this.goal = null;
    if (instant || !this.p) { this.p = p; this.c = c; this.trip = null; }
    else this.trip = { p0: this.p, c0: this.c, p, c, k: 0, time: clamp(0.45 + Math.abs(Math.log(p / this.p)) * 0.13 + Math.min(0.3, (Math.abs(c - this.c) * Math.min(p, this.p)) / 9000), 0.45, 1.25) };
    this.v.wake();
  }
  all(instant = this.v.calm) { this.fly((this.first + this.last) / 2, this.full / 0.95, instant); }
  focus() {
    const { items, today } = this.v;
    if (!items.length) return today;
    const { c, p } = this.trip ?? this, half = this.v.W / 2 / p, end = items[items.length - 1].d;
    if (end <= c + half * 1.02 && end >= c - half) return end;
    const k = this.v.indexOf(c), a = items[Math.max(0, k - 1)], b = items[Math.min(items.length - 1, k)];
    return Math.abs(a.d + 0.5 - c) < Math.abs(b.d + 0.5 - c) ? a.d : b.d;
  }
  go(level: Level, d = this.focus()) {
    const x = fromNumber(d), y = x.getUTCFullYear(), m = x.getUTCMonth();
    if (level === 4) return this.all();
    if (level === 3) return this.fly((yearStart(y) + yearStart(y + 1)) / 2, 374);
    if (level === 2) { const a = numberOf(y, m, 1), b = numberOf(y, m + 1, 1); return this.fly((a + b) / 2, b - a + 1.4); }
    if (level === 1) return this.fly(d - ((x.getUTCDay() + 6) % 7) + 3.5, 7.2);
    const spans = (this.days.get(d) ?? []).filter(timed).map(spanOf);
    let a = 14, b = 25;
    if (spans.length) { a = (Math.min(...spans.map((s) => s[0])) - d) * 24 - 2; b = (Math.max(...spans.map((s) => s[1])) - d) * 24 + 2; if (b - a < 9) { const mid = (a + b) / 2; a = mid - 4.5; b = mid + 4.5; } }
    this.fly(d + (a + b) / 48, (b - a) / 24);
  }
  zoom(direction: 1 | -1) {
    const now = this.v.W / (this.trip?.p ?? this.p), whole = this.level === 4 && this.c === (this.first + this.last) / 2;
    this.fly(direction > 0 && whole ? this.focus() : this.trip?.c ?? this.c, direction > 0 ? now / 2.4 : now * 2.4);
  }
  step(direction: 1 | -1) { const days = this.v.W / this.p; this.fly((this.trip?.c ?? this.c) + direction * days * 0.8, days); }
  reveal(item: Item) {
    const x = this.v.W / 2 + (item.at - (this.trip?.c ?? this.c)) * (this.trip?.p ?? this.p);
    if (this.level > 2) this.go(2, item.d); else if (x < this.v.W * 0.1 || x > this.v.W * 0.9) this.fly(item.at, this.v.W / (this.trip?.p ?? this.p));
  }

  wheel(dx: number, dy: number, x: number, _y: number, pinch: boolean, shift: boolean) {
    if (shift || Math.abs(dx) > Math.abs(dy)) { this.trip = null; this.goal = null; this.c = this.bound(this.c + (dx || dy) / this.p, this.p); return; }
    const t = this.goal && Math.abs(this.goal.x - x) < 30 ? this.goal.t : this.T(x);
    this.trip = null; this.velocity = 0;
    this.goal = { t, x, p: clamp((this.goal?.p ?? this.p) * Math.exp(-clamp(dy, -240, 240) * (pinch ? 0.011 : 0.0026)), this.minP, this.maxP) };
  }
  pinch(k: number, x: number) {
    this.trip = this.goal = null;
    const t = this.T(x);
    this.p = clamp(this.p * k, this.minP, this.maxP); this.c = this.bound(t - (x - this.v.W / 2) / this.p, this.p);
  }
  grab(x: number, y: number) {
    this.trip = this.goal = null; this.velocity = 0;
    this.mini = y > this.v.H - this.miniH && this.v.items.length > 1;
    if (this.mini) this.scrub(x);
  }
  private scrub(x: number) { const { a, k } = this.map; this.c = this.bound((x - a) / k + this.first, this.p); this.v.wake(); }
  drag(dx: number, _dy: number, x: number) { if (this.mini) this.scrub(x); else this.c = this.bound(this.c - dx / this.p, this.p); }
  drop(vx: number, _vy: number, tapped: boolean) { if (!this.mini && !tapped) this.velocity = clamp(vx, -4500, 4500); }

  private move(dt: number) {
    if (this.trip) {
      const t = this.trip;
      t.k = Math.min(1, t.k + dt / t.time);
      const e = t.k < 0.5 ? 4 * t.k ** 3 : 1 - (-2 * t.k + 2) ** 3 / 2;
      this.p = t.p0 * (t.p / t.p0) ** e;
      if (Math.abs(t.p / t.p0 - 1) < 0.02) this.c = t.c0 + (t.c - t.c0) * e;
      else { const fixed = (t.c * t.p - t.c0 * t.p0) / (t.p - t.p0); this.c = fixed + ((t.c0 - fixed) * t.p0) / this.p; }
      if (t.k === 1) { this.p = t.p; this.c = t.c; this.trip = null; }
      return true;
    }
    if (this.goal) {
      const g = this.goal, k = this.v.calm ? 1 : 1 - Math.exp(-dt * 15);
      this.p *= (g.p / this.p) ** k;
      if (Math.abs(g.p / this.p - 1) < 0.001) { this.p = g.p; this.goal = null; }
      this.c = this.bound(g.t - (g.x - this.v.W / 2) / this.p, this.p);
      return true;
    }
    if (Math.abs(this.velocity) > 8) { this.c = this.bound(this.c - (this.velocity * dt) / this.p, this.p); this.velocity *= Math.exp(-dt * 4.2); return true; }
    return false;
  }

  /* ── Arrangement ── */

  private get miniH() { return this.v.phone ? 34 : 42; }
  private get top() { return this.v.phone ? 8 : 14; }
  private get stacked() { return this.kind === "years" || this.kind === "months"; }
  private get dots() { return this.stacked && this.stack.w < DOTS; }

  private arrange() {
    const { W, H, phone, calm } = this.v, days = W / this.p, base = H - this.miniH - (phone ? 46 : 54);
    this.kind = days <= 1.7 ? "hours" : days <= 64 ? "days" : 30.44 * this.p >= 26 ? "months" : "years";
    // Films without a time wait below the axis, on the day in the middle
    const bay = this.kind === "hours" && (this.days.get(Math.floor(this.c)) ?? []).some((i) => !timed(i));
    const want = base - (bay ? (phone ? 96 : 112) : 0);
    this.axis = this.axis && !calm ? this.axis + (want - this.axis) * 0.2 : want;
    if (Math.abs(want - this.axis) < 0.4) this.axis = want;
    this.settling = this.axis !== want;

    if (this.stacked) {
      const years = this.kind === "years", colMin = (years ? 365 : 28) * this.p, gap = clamp(colMin * 0.12, 1, 16), most = years ? this.topY : this.topM, room = base - this.top - 30, use = colMin - gap;
      let n = 1, cell = 0;
      for (let k = 1; k < 70; k++) { const size = Math.min(use / k, 92, room / Math.ceil(most / k) / 1.5); if (size > cell + 0.01) { cell = size; n = k; } }
      this.stack = { years, n, cell, gap, w: Math.max(0.8, cell - (cell > 34 ? 5 : cell > 14 ? 2.5 : cell > 6 ? 1.2 : 0.6)) };
      this.key = `${this.edition}${this.kind}${n}${this.dots}`;
      return;
    }
    const step = Math.floor(Math.log(this.p) / Math.log(STEP));
    this.quantum = STEP ** step;
    this.tidy = this.kind === "days" && this.quantum >= 100;
    this.room = base - (this.kind === "hours" ? (phone ? 60 : 70) : 0) - this.top - 26;
    this.size = 0;
    // Days and weeks stand apart from each other, so each uses the size that suits it. Closer together, neighbours share one.
    if (this.kind === "days" && !this.tidy) for (let q = quarterOf(this.T(0)); q <= quarterOf(this.T(W)); q++) if (this.quarters.has(q)) this.size = Math.max(this.size, this.sizeOf(`q${q}`, this.quarters.get(q)!));
    this.key = `${this.edition}${this.kind}${step}:${this.size}`;
  }
  private fitOf(i: Item): Fit {
    if (this.kind === "hours") { const list = this.days.get(i.d)!.filter(timed); return this.fitAt(`d${i.d}`, list, this.sizeOf(`d${i.d}`, list)); }
    if (this.tidy) { const k = `w${weekOf(i.d)}`, list = this.weeks.get(weekOf(i.d))!; return this.fitAt(k, list, this.sizeOf(k, list)); }
    const q = quarterOf(i.d);
    return this.fitAt(`q${q}`, this.quarters.get(q)!, this.size);
  }
  /** The largest poster size at which everything finds a free lane. */
  private sizeOf(part: string, list: Item[]) {
    const key = `${part}@${this.quantum.toFixed(2)}`, have = this.sizes.get(key);
    if (have !== undefined) return have;
    let best = SIZES.length - 1;
    for (let n = 0; n < SIZES.length; n++) if (SIZES[n] <= (this.v.phone ? 130 : 178) && this.lanesAt(n) >= 1 && !this.fitAt(part, list, n).missed) { best = n; break; }
    this.sizes.set(key, best);
    return best;
  }
  private unitAt(n: number) { const w = SIZES[n], text = w >= 85 ? 38 : 0; return { w, text, unit: w * 1.5 + text + (w > 50 ? 14 : 7) }; }
  private lanesAt(n: number) { return Math.floor((this.room + 6) / this.unitAt(n).unit); }

  private fitAt(part: string, list: Item[], n: number): Fit {
    const p = this.quantum, key = `${part}@${p.toFixed(2)}:${n}`, have = this.fits.get(key);
    if (have) return have;
    const { w, text, unit } = this.unitAt(n), lanes = Math.max(1, this.lanesAt(n)), hours = this.kind === "hours", gap = w > 50 ? 12 : 5;
    const fit: Fit = { ...NO_FIT, w, unit, text, lane: new Map(), at: new Map(), host: new Map(), more: new Map(), missed: 0 };
    const end = Array<number>(lanes).fill(-1e9), last = Array<Item | null>(lanes).fill(null);
    // Neighbouring parts are arranged on their own, so nobody may lean over the border
    const q = hours || this.tidy || !list.length ? null : quarterOf(list[0].d), from = q === null ? -1e9 : numberOf(Math.floor(q / 4), (q % 4) * 3, 1) * p + w / 2 + gap / 2, to = q === null ? 1e9 : numberOf(Math.floor(q / 4), (q % 4) * 3 + 3, 1) * p - w / 2 - gap / 2;
    for (const i of list) {
      let l = -1, put = 0, x: number;
      if (hours) { const s = spanOf(i); x = put = ((s[0] + s[1]) / 2) * p; l = end.findIndex((e) => x - w / 2 >= e); }
      else {
        x = i.at * p;
        const lo = this.tidy ? i.d * p + w / 2 + 4 : clamp(x - w * 1.05, from, to), hi = this.tidy ? Math.max(lo, (i.d + 1) * p - w / 2 - 4) : clamp(x + w * 1.05, from, to), want = clamp(x, lo, hi);
        let best = 1e9;
        for (let k = 0; k < lanes; k++) {
          const at = Math.max(want, end[k] + w / 2);
          if (at > hi + 0.5) continue;
          const cost = ((at - want) / w) * 0.85 + k;
          if (cost < best) { best = cost; l = k; put = at; }
        }
      }
      if (l >= 0) { fit.lane.set(i, l); fit.at.set(i, (put - x) / w); end[l] = put + w / 2 + gap; last[l] = i; continue; }
      fit.missed++;
      const host = last.reduce<Item | null>((a, b) => (b && (!a || Math.abs(b.at - i.at) < Math.abs(a.at - i.at)) ? b : a), null);
      fit.host.set(i, host);
      if (host) fit.more.set(host, (fit.more.get(host) ?? 0) + 1);
    }
    if (this.fits.size > 900) this.fits.clear();
    this.fits.set(key, fit);
    return fit;
  }

  private place = (i: Item): Place | null => {
    if (this.stacked) {
      const { years, n, cell, w } = this.stack, k = (years ? this.slotY : this.slotM)[i.id], hidden = (years ? this.behindY : this.behindM)[i.id];
      const a = this.X(years ? yearStart(i.year) : monthStart(i.month)), b = this.X(years ? yearStart(i.year + 1) : monthStart(i.month + 1)), left = (a + b - n * cell) / 2;
      return [left + ((k % n) + 0.5) * cell, this.axis - 9 - (Math.floor(k / n) + 0.5) * cell * 1.5, w, w * 1.5, hidden ? 0 : 1];
    }
    if (this.kind === "hours" && !timed(i)) {
      const list = this.days.get(i.d)!.filter((x) => !timed(x)), w = this.v.phone ? 44 : 54, cell = this.bayCell(list.length);
      const a = this.X(i.d) + 16, left = clamp(16, a, Math.max(a, this.X(i.d + 1) - 16 - cell * list.length));
      return [left + list.indexOf(i) * cell + w / 2, this.axis + (this.v.phone ? 60 : 66) + w * 0.75, w, w * 1.5, 1];
    }
    const fit = this.fitOf(i), behind = fit.host.get(i), who = behind ?? i, lane = fit.lane.get(who);
    if (lane === undefined) return null;
    const s = this.kind === "hours" ? spanOf(who) : null;
    return [this.X(s ? (s[0] + s[1]) / 2 : who.at) + (fit.at.get(who) ?? 0) * fit.w, this.axis - 24 - lane * fit.unit - fit.text - fit.w * 0.75, fit.w, fit.w * 1.5, behind ? 0 : 1];
  };
  private bayCell(n: number) { return this.v.phone ? Math.min(168, (this.v.W - 24) / Math.min(n, 2)) : Math.min(226, Math.max(132, (this.v.W - 32) / n)); }
  private visible() {
    const pad = this.kind === "years" ? 366 : this.kind === "months" ? 31 : 178 / this.p + 1;
    return this.v.items.slice(this.v.indexOf(Math.floor(this.T(0) - pad)), this.v.indexOf(Math.ceil(this.T(this.v.W) + pad)));
  }

  /* ── Drawing ── */

  draw(now: number, dt: number) {
    const { v } = this, moving = this.move(dt);
    if (!this.p) return false;
    this.arrange();
    const days = v.W / this.p;
    this.level = Math.abs(this.p / this.wholeP - 1) < 0.02 ? 4 : days > 62 ? 3 : days > 11 ? 2 : days > 1.7 ? 1 : 0;
    this.backdrop();
    if (this.dots) { this.flow.run(this.key, [], now, () => null); this.columns(now); this.totals(1); }
    else {
      const list = this.visible().map((i) => [i, this.place(i)]).filter((x): x is Placed => x[1] !== null);
      const drawn = this.flow.run(this.key, list, now, this.place, (s) => [0, 26, -s[2] * 0.2, -s[3] * 0.2, -1]);
      if (!this.stacked) this.stems(drawn);
      const eps = this.kind === "months" ? this.epsM : this.kind === "years" ? this.epsY : null;
      for (const [i, s] of drawn) if (i !== v.hover && i !== v.selected) tile(v, i, s, eps?.[i.id]);
      for (const [i, s] of drawn) if (i === v.hover || i === v.selected) tile(v, i, s, eps?.[i.id]);
      const shown = this.flow.busy ? smooth(now - this.flow.since, 140, 420) : 1;
      if (this.stacked) this.totals(shown); else this.captions(drawn, shown);
    }
    this.ruler(); this.overview();
    return moving || this.flow.busy || this.settling;
  }
  hit(x: number, y: number) {
    if (this.dots) return this.dotAt(x, y);
    return y > this.axis + 40 && this.kind !== "hours" ? null : this.flow.hit(x, y);
  }
  tap(x: number, y: number, i: Item | null) {
    if (this.mini) return true;
    const s = i && this.flow.shown.get(i);
    if (i && s && s[2] >= 15) {
      // "+3" on a poster: go closer until everybody has a place
      if (!this.stacked && this.fitOfSafe(i)?.more.get(i) && y < s[1] - s[3] * 0.3) { this.fly(i.at, this.v.W / this.p / 3); return true; }
      return false;
    }
    const d = Math.floor(this.T(x));
    if (d < this.first - 3 || d > this.last + 3) return true;
    if (this.kind === "years") this.go(3, d); else if (this.kind === "months") this.go(2, d); else if (this.kind === "days" && y > this.axis - 6) this.go(this.level === 1 ? 0 : 1, d);
    return true;
  }
  private fitOfSafe(i: Item) { return this.kind === "hours" && !timed(i) ? null : this.fitOf(i); }

  private dotAt(x: number, y: number) {
    const { years, n, cell } = this.stack, day = fromNumber(Math.floor(this.T(x))), k = years ? day.getUTCFullYear() : day.getUTCFullYear() * 12 + day.getUTCMonth(), column = (years ? this.years : this.months).get(k);
    if (!column) return null;
    const a = this.X(years ? yearStart(k) : monthStart(k)), b = this.X(years ? yearStart(k + 1) : monthStart(k + 1)), col = Math.floor((x - (a + b - n * cell) / 2) / cell), row = Math.floor((this.axis - 9 - y) / (cell * 1.5));
    return col < 0 || col >= n || row < 0 ? null : column.slots[row * n + col] ?? null;
  }
  /** Each column is one ready picture, so tens of thousands of posters cost no more than a few. */
  private columns(now: number) {
    const { v } = this, { g } = v, { years, n, cell, w } = this.stack, map = years ? this.years : this.months;
    posters.budget = 160;
    // Redrawing a crowded column takes time, so a few posters' worth per frame; the old picture stands in meanwhile
    let left = 2400;
    for (const [k, column] of map) {
      const a = this.X(years ? yearStart(k) : monthStart(k)), b = this.X(years ? yearStart(k + 1) : monthStart(k + 1));
      if (b < 0 || a > v.W) continue;
      const key = `${years}${k}`, rows = Math.ceil(column.slots.length / n);
      let t = this.towers.get(key);
      const stale = !t || t.n !== n || t.dark !== v.c.dark || cell / t.cell > 1.25 || cell / t.cell < 0.75, fresh = t && t.version !== posters.version && now - t.made > 500;
      if ((stale || fresh) && left > 0) { left -= column.slots.length; t = this.tower(column.slots, n, cell, w, rows, now); this.towers.set(key, t); }
      else if (stale) v.wake();
      else if (t && t.version !== posters.version) setTimeout(() => v.wake(), 200);
      if (t) g.drawImage(t.canvas, (a + b - t.n * cell) / 2, this.axis - 9 - Math.ceil(column.slots.length / t.n) * cell * 1.5, t.n * cell, Math.ceil(column.slots.length / t.n) * cell * 1.5);
    }
  }
  private tower(slots: Item[], n: number, cell: number, w: number, rows: number, now: number): Tower {
    const { dpr, c, font } = this.v, canvas = document.createElement("canvas"), k = cell * dpr, side = Math.max(1, w * dpr);
    canvas.width = Math.max(1, Math.ceil(n * k)); canvas.height = Math.max(1, Math.ceil(rows * k * 1.5));
    const g = canvas.getContext("2d")!, sx = canvas.width / n, sy = canvas.height / rows;
    let missing = false;
    slots.forEach((i, at) => {
      const x = (at % n) * sx, y = canvas.height - (Math.floor(at / n) + 1) * sy, s = posters.sprite(i.movie, 12, font);
      if (s) g.drawImage(s.canvas, s.x, s.y, s.w, s.h, x, y, side, Math.max(1, sy - (sx - side))); else { missing = true; g.fillStyle = c.line; g.fillRect(x, y, side, Math.max(1, sy - (sx - side))); }
    });
    return { canvas, n, cell, version: missing ? -1 : posters.version, made: now, dark: c.dark };
  }

  private backdrop() {
    const { g, c, W } = this.v;
    if (this.kind !== "days" || this.p < 9) return;
    g.fillStyle = c.soft; g.globalAlpha = smooth(this.p, 9, 22) * 0.5;
    for (let d = Math.floor(this.T(0)) - 1; d <= this.T(W); d++) if (fromNumber(d).getUTCDay() === 6) g.fillRect(this.X(d), 0, this.p * 2, this.axis);
    g.globalAlpha = 1;
  }
  /** Ties each poster to its moment on the axis. */
  private stems(drawn: Placed[]) {
    const { g, c, W, H } = this.v, hours = this.kind === "hours";
    // A line to a higher poster passes behind the words of a lower one, never through them
    const words = new Path2D();
    words.rect(0, 0, W, H);
    for (const [i, s] of drawn) if (s[4] > 0.5 && s[2] >= 70 && (!hours || timed(i)) && this.fitOf(i).text) words.rect(s[0] - s[2] / 2 - 3, s[1] + s[3] / 2 + 5, s[2] + 6, 34);
    g.save(); g.clip(words, "evenodd");
    const today = this.X(this.v.now);
    if (today > 0 && today < W) { g.strokeStyle = c.accent; g.lineWidth = 1; g.globalAlpha = 0.7; g.beginPath(); g.moveTo(today, this.top); g.lineTo(today, this.axis); g.stroke(); }
    for (const [i, s] of drawn) {
      if (s[4] < 0.05 || (hours && !timed(i))) continue;
      const sure = timed(i), fit = this.fitOf(i), x = hours ? s[0] : this.X(i.at), from = s[1] + s[3] / 2 + fit.text, bend = this.axis - 22;
      g.globalAlpha = s[4]; g.strokeStyle = c.label3; g.lineWidth = 1; g.setLineDash(sure ? [] : [2, 3]);
      g.beginPath(); g.moveTo(s[0], Math.min(from + 3, bend)); g.lineTo(s[0], bend); g.bezierCurveTo(s[0], bend + 11, x, bend + 7, x, this.axis - 4); g.stroke(); g.setLineDash([]);
      if (hours) {
        const [a, b] = spanOf(i), left = this.X(a), wide = Math.max(6, this.X(b) - left);
        // Faint where the end follows only from the running time
        g.globalAlpha = s[4] * (i.start !== null && i.end !== null ? 1 : 0.5);
        g.fillStyle = posters.tone(g, i.movie, c.dark); g.beginPath(); g.roundRect(left, this.axis - 5, wide, 10, 5); g.fill();
        continue;
      }
      g.beginPath(); g.arc(x, this.axis, 3.4, 0, 7); g.fillStyle = sure ? c.accent : c.bg; g.fill();
      if (!sure) { g.strokeStyle = c.accent; g.lineWidth = 1.3; g.stroke(); }
    }
    g.restore();
    g.globalAlpha = 1;
  }
  private captions(drawn: Placed[], shown: number) {
    const { v } = this, { g, c, phone, font } = v;
    for (const [i, s] of drawn) {
      if (s[4] < 0.9) continue;
      g.globalAlpha = shown;
      if (this.kind === "hours" && !timed(i)) {
        const x = s[0] + s[2] / 2 + 10, w = this.bayCell(this.days.get(i.d)!.filter((k) => !timed(k)).length) - s[2] - 22;
        g.fillStyle = c.label; g.font = `600 13px ${font}`; g.fillText(cut(g, i.movie.title, w), x, s[1] - 8);
        g.fillStyle = c.label2; g.font = `400 12px ${font}`; g.fillText(cut(g, shortWhat(i), w), x, s[1] + 9); g.fillStyle = c.label3; g.fillText(cut(g, whenOf(i), w), x, s[1] + 26);
        continue;
      }
      const fit = this.fitOf(i), more = fit.more.get(i);
      if (more) pill(v, s[0] + s[2] / 2 + 4, s[1] - s[3] / 2 - 6, `+${more}`, 99, true);
      if (!fit.text || s[2] < 70) continue;
      const y = s[1] + s[3] / 2, w = s[2] + 4, when = this.kind === "hours" ? whenOf(i) : shortWhen(i);
      g.textAlign = "center"; g.fillStyle = c.label; g.font = `600 ${phone ? 11.5 : 12.5}px ${font}`; g.fillText(cut(g, own(g, i.movie.title, w), w), s[0], y + 18);
      g.fillStyle = c.label2; g.font = `400 ${phone ? 10.5 : 11.5}px ${font}`;
      g.fillText(cut(g, i.eps ? `S${i.season} E${runs(i.numbers)}${timed(i) ? ` · ${when}` : ""}` : when, w), s[0], y + 33);
      g.textAlign = "left";
    }
    g.globalAlpha = 1;
  }
  /** Hours above each column */
  private totals(alpha: number) {
    const { g, c, W, font } = this.v, { years, n, cell } = this.stack, size = (years ? 365 : 30.4) * this.p;
    if (size < 26) return;
    g.textAlign = "center"; g.font = `550 ${size > 60 ? 12.5 : 10.5}px ${font}`; g.fillStyle = c.label2; g.globalAlpha = alpha;
    for (const [k, column] of years ? this.years : this.months) {
      const a = this.X(years ? yearStart(k) : monthStart(k)), b = this.X(years ? yearStart(k + 1) : monthStart(k + 1));
      if (b < 0 || a > W || !column.minutes) continue;
      g.fillText(column.minutes < 60 ? `${column.minutes}m` : `${Math.round(column.minutes / 60)}h`, (a + b) / 2, this.axis - 9 - Math.ceil(column.slots.length / n) * cell * 1.5 - 9);
    }
    g.textAlign = "left"; g.globalAlpha = 1;
  }

  private ruler() {
    const { g, c, W, phone, font, today } = this.v, y = this.axis, { p } = this, a = this.T(-60), b = this.T(W + 60), from = fromNumber(Math.floor(a)), to = fromNumber(Math.ceil(b));
    g.strokeStyle = c.line; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke();
    const small = `500 ${phone ? 11 : 12}px ${font}`, bold = `650 ${phone ? 11 : 12}px ${font}`, strong = `650 ${phone ? 13 : 14.5}px ${font}`, r1 = 21, r2 = phone ? 39 : 43;
    const tick = (t: number, len: number, alpha: number) => { if (alpha <= 0) return; g.globalAlpha = alpha; g.strokeStyle = c.label3; const x = Math.round(this.X(t)) + 0.5; g.beginPath(); g.moveTo(x, y + 1); g.lineTo(x, y + 1 + len); g.stroke(); g.globalAlpha = 1; };
    const text = (s: string, x: number, row: number, alpha: number, color: string, f: string, align: CanvasTextAlign = "center") => { if (alpha <= 0) return; g.globalAlpha = alpha; g.fillStyle = color; g.font = f; g.textAlign = align; g.fillText(s, x, y + row); g.textAlign = "left"; g.globalAlpha = 1; };
    /** Middle of the part that is on screen, but never outside its own stretch. */
    const middle = (x0: number, x1: number, w: number) => clamp((Math.max(x0, 0) + Math.min(x1, W)) / 2, x0 + w / 2 + 4, Math.max(x0 + w / 2 + 4, x1 - w / 2 - 4));

    if (this.stacked) {
      const month = 30.4 * p, year = 365 * p;
      for (let k = Math.max(from.getUTCFullYear(), fromNumber(this.first).getUTCFullYear()); k <= Math.min(to.getUTCFullYear(), fromNumber(this.last - 1).getUTCFullYear()); k++) {
        const x0 = this.X(yearStart(k)), x1 = this.X(yearStart(k + 1));
        tick(yearStart(k), 9, 1);
        if (month >= 11) for (let m = 0; m < 12; m++) {
          const s = numberOf(k, m, 1), e = numberOf(k, m + 1, 1), x = (this.X(s) + this.X(e)) / 2;
          if (x < -20 || x > W + 20) continue;
          tick(s, 4, 0.7); text(month < 30 ? MONTHS[m][0] : MONTHS[m].slice(0, 3), x, r1, smooth(month, 13, 17), s <= today && e > today ? c.ink : c.label2, small);
        }
        if (Math.min(x1, W) - Math.max(x0, 0) > Math.min(44, year * 0.6) && (year >= 16 || k % Math.ceil(16 / year) === 0)) text(year < 34 ? `’${String(k).slice(2)}` : String(k), clamp((Math.max(x0, 0) + Math.min(x1, W)) / 2, x0 + 20, Math.max(x0 + 20, x1 - 20)), month > 13 ? r2 : r1 + 4, 1, c.label, strong);
      }
      return;
    }
    const hours = this.kind === "hours", named = p >= 44, roomy = p >= 150;
    if (hours) {
      const px = p / 24, every = px >= 44 ? 1 : px >= 22 ? 2 : px >= 15 ? 3 : 6;
      for (let h = Math.floor((a * 24) / every) * every; h <= b * 24; h += every) { const of = ((h % 24) + 24) % 24; tick(h / 24, of ? 5 : 11, 0.8); text(clock(of * 60), this.X(h / 24), r1, 1, c.label2, small); }
    }
    for (let d = Math.floor(a); d <= b; d++) {
      const date = fromNumber(d), n = date.getUTCDate(), isToday = d === today, list = this.days.get(d);
      if (hours) {
        const x0 = this.X(d), x1 = this.X(d + 1), s = `${short(d)} ${n} ${MONTHS[date.getUTCMonth()]}`;
        if (x1 <= 0 || x0 >= W) continue;
        g.font = strong; const w = g.measureText(s).width;
        text(s, clamp(this.v.gutter, x0 + 10, Math.max(x0 + 10, x1 - w - 10)), r2, 1, isToday ? c.ink : c.label, strong, "left");
        continue;
      }
      tick(d, n === 1 ? 11 : 4, p >= 9 || n === 1 ? 0.7 : 0);
      const x = this.X(d + 0.5), show = p >= (phone ? 17 : 21) || ((n - 1) % 7 === 0 && n < 29);
      text(named ? `${short(d)} ${n}` : String(n), x, r1, show ? 1 : 0, isToday ? c.ink : list ? c.label2 : c.label3, isToday || (named && list) ? bold : small);
      if (roomy && list) { const t = this.v.tally(d, d); text(cut(g, brief(t), p - 10), x, r2 - 3, 1, c.label3, `400 11.5px ${font}`); }
    }
    if (this.kind === "days" && !roomy) for (let k = from.getUTCFullYear() * 12 + from.getUTCMonth(); k <= to.getUTCFullYear() * 12 + to.getUTCMonth(); k++) {
      const x0 = this.X(monthStart(k)), x1 = this.X(monthStart(k + 1)), s = `${MONTHS[k % 12]} ${Math.floor(k / 12)}`;
      if (x1 < 0 || x0 > W) continue;
      g.font = strong; const w = g.measureText(s).width;
      if (Math.min(x1, W) - Math.max(x0, 0) >= w * 0.6) text(s, middle(x0, x1, w), r2, 1, c.label, strong);
    }
  }

  /** Where you are in the whole history. */
  private get map() { const a = this.v.gutter, w = this.v.W - 2 * a; return { a, w, k: w / this.full }; }
  private overview() {
    const { g, c, W, H, items } = this.v;
    if (items.length < 2) return;
    const { a, w, k } = this.map, h = this.miniH - 14, y0 = H - 6, gap = 30.4 * k > 6 ? 2 : 0.8, at = (d: number) => a + (d - this.first) * k;
    const l = clamp(at(this.T(0)), a, a + w), r = clamp(at(this.T(W)), a, a + w), whole = r - l > w - 2;
    for (const [month, column] of this.months) {
      const x = at(Math.max(this.first, monthStart(month))), bar = Math.max(1, Math.min(a + w, at(monthStart(month + 1))) - x - gap), high = Math.max(2, (column.count / this.topCount) * (h - 6)), on = !whole && x + bar > l - 1 && x < r + 1;
      g.fillStyle = on ? c.accent : c.label3; g.globalAlpha = on ? 0.95 : 0.5; g.fillRect(x, y0 - high, bar, high);
    }
    g.globalAlpha = 1;
    if (whole) return;
    const wide = Math.max(12, r - l), x = clamp((l + r - wide) / 2, a, a + w - wide);
    g.strokeStyle = c.label2; g.lineWidth = 1.5; g.beginPath(); g.roundRect(x, y0 - h - 1, wide, h + 4, 5); g.stroke();
  }

  range(): Range {
    const { W, today } = this.v, last = Math.max(today, this.last - 1), at = (x: number) => clamp(Math.floor(this.T(x)), this.first, last);
    const mid = fromNumber(at(W / 2)), y = mid.getUTCFullYear(), m = mid.getUTCMonth(), from = at(W * 0.02), to = at(W * 0.98), a = fromNumber(from), b = fromNumber(to);
    if (this.level === 4) return { label: a.getUTCFullYear() === b.getUTCFullYear() ? String(b.getUTCFullYear()) : `${a.getUTCFullYear()} – ${b.getUTCFullYear()}`, from, to };
    // Whole periods when they fill the view, otherwise exactly what is seen
    const whole = (s: number, e: number, label: string): Range | null => (Math.abs(this.T(0) - s) < (e - s) * 0.12 && Math.abs(this.T(W) - e) < (e - s) * 0.12 ? { label, from: s, to: e - 1 } : null);
    const part = (d: Date, year: boolean) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)}${year ? ` ${d.getUTCFullYear()}` : ""}`, stretch: Range = { label: `${part(a, a.getUTCFullYear() !== b.getUTCFullYear())} – ${part(b, true)}`, from, to };
    if (this.level === 3) return whole(yearStart(y), yearStart(y + 1), String(y)) ?? { ...stretch, label: `${MONTHS[a.getUTCMonth()].slice(0, 3)}${a.getUTCFullYear() !== b.getUTCFullYear() ? ` ${a.getUTCFullYear()}` : ""} – ${MONTHS[b.getUTCMonth()].slice(0, 3)} ${b.getUTCFullYear()}` };
    if (this.level === 2) return whole(monthStart(y * 12 + m), monthStart(y * 12 + m + 1), `${MONTHS[m]} ${y}`) ?? stretch;
    if (this.level === 1) { const s = Math.floor(this.T(0) + 0.5), e = Math.max(s, Math.floor(this.T(W) - 0.5)), x = fromNumber(s), y = fromNumber(e); return { label: `${part(x, x.getUTCFullYear() !== y.getUTCFullYear())} – ${part(y, true)}`, from: s, to: e }; }
    return { label: longDay(at(W / 2)), from: at(W / 2), to: at(W / 2) };
  }
}

/** What a screen reader says about an item. */
export const describe = (i: Item) => [i.movie.title, whatOf(i), longDay(dayOf(i.d)), whenOf(i), i.rating !== null && `Rated ${i.rating} out of 10`, i.nth > 1 && `Seen ${count(i.nth, "time")}`].filter(Boolean).join(". ");
