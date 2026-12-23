import type { Kind } from '../engine/pipeline';
import { PALETTES, type Palette, type Theme } from './palette';
import { type CityState, type VehicleState, emptyCity } from './state';

/**
 * Isometric night city on a 2D canvas. Everything that never moves is painted once into an
 * off-screen layer, so a frame only draws lit windows, cubes, vehicles and labels.
 *
 * World axes: x runs along the road, y towards the viewer, z up. Units are "tiles".
 */

const TOWER_H = 5.2;
const LANE = { F: 0.95, B: 1.85 };
const ROAD = { from: 0.45, to: 2.35 };
const ROWS = 9;
const COLS = 4;

/** Small seeded generator, so the city looks the same on every phone. */
function mulberry(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Ctx = CanvasRenderingContext2D;
type P = [number, number];

export class City {
  private ctx: Ctx;
  private layer = document.createElement('canvas');
  private pal: Palette = PALETTES.dark;
  private glow!: Record<Kind, HTMLCanvasElement>;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private u = 20;
  private ox = 0;
  private oy = 0;
  private stages = 2;
  private state: CityState = emptyCity(2);
  private queued = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.setTheme('dark');
    new ResizeObserver(() => this.resize()).observe(canvas);
    // A canvas does not redraw by itself when its font arrives.
    document.fonts?.load('600 16px "Space Grotesk"').then(() => this.request());
  }

  setTheme(theme: Theme) {
    this.pal = PALETTES[theme];
    this.glow = { F: glowSprite(this.pal.F.glow), B: glowSprite(this.pal.B.glow) };
    if (!this.w) return;
    this.paintLayer();
    this.request();
  }

  show(state: CityState) {
    this.state = state;
    if (state.towers.length !== this.stages) {
      this.stages = state.towers.length;
      this.layout();
    }
    this.request();
  }

  private request() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false;
      this.draw();
    });
  }

  private resize() {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = r.width;
    this.h = r.height;
    for (const c of [this.canvas, this.layer]) {
      c.width = Math.round(this.w * this.dpr);
      c.height = Math.round(this.h * this.dpr);
    }
    this.layout();
    this.draw();
  }

  private spacing() {
    return this.stages === 2 ? 7 : this.stages === 3 ? 5.6 : 5;
  }
  private towerX(s: number) {
    return (s - (this.stages - 1) / 2) * this.spacing();
  }

  private layout() {
    if (!this.w) return;
    const span = (this.stages - 1) * this.spacing();
    // From the left side of the first tower to the cubes beside the last one.
    const left = -span / 2 - 1.7;
    const right = span / 2 + 4.4;
    // From the first tower's name down to the road in front of the last tower.
    const top = (-span / 2 - 1) / 2 - TOWER_H - 2.4;
    const bottom = (span / 2 + LANE.B + 0.4) / 2;
    const tall = bottom - top + 0.3;
    // On a small stage the names keep a readable size, so they need a fixed strip above the towers.
    const names = 38;
    this.u = Math.min(this.w / (right - left), this.h / tall, (this.h - names) / (tall - 2.4), 64);
    this.ox = this.w / 2 - ((left + right) / 2) * this.u;
    this.oy = Math.max(this.h / 2 - ((top + bottom) / 2) * this.u, names - (top + 2.4) * this.u);
    this.paintLayer();
  }

  private p(x: number, y: number, z = 0): P {
    return [this.ox + (x - y) * this.u, this.oy + ((x + y) / 2 - z) * this.u];
  }

  // ---- static layer ---------------------------------------------------------------------------

  private paintLayer() {
    const c = this.layer.getContext('2d')!;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.w, this.h);
    const { u } = this;
    const reachX = Math.ceil((this.w / 2 + this.h) / u) + 4;

    // Ground, with street light spilling from the road.
    const ground = c.createLinearGradient(0, 0, 0, this.h);
    ground.addColorStop(0, this.pal.ground[0]);
    ground.addColorStop(0.55, this.pal.ground[1]);
    ground.addColorStop(1, this.pal.ground[2]);
    c.fillStyle = ground;
    c.fillRect(0, 0, this.w, this.h);

    // Pavement blocks between the streets.
    const rnd = mulberry(11);
    const block = 3.2;
    const plots: { x: number; y: number; w: number; d: number; h: number; lit: number }[] = [];
    const near = (x: number) => Array.from({ length: this.stages }, (_, s) => Math.abs(x - this.towerX(s))).some((d) => d < 3.1);
    for (let gy = -9; gy <= 5; gy++) {
      const y0 = gy < 0 ? gy * block - 1.7 : ROAD.to + 0.75 + gy * block;
      for (let gx = -Math.ceil(reachX / block); gx <= reachX / block; gx++) {
        const x0 = gx * block + (gy % 2) * 0.6;
        const [px, py] = this.p(x0 + 1.3, y0 + 1.3);
        if (px < -6 * u || px > this.w + 6 * u || py < -3 * u || py > this.h + 7 * u) continue;
        this.quad(c, [this.p(x0, y0), this.p(x0 + 2.7, y0), this.p(x0 + 2.7, y0 + 2.7), this.p(x0, y0 + 2.7)], ...this.pal.plot);
        for (const [dx, dy] of [[0.15, 0.15], [1.45, 0.15], [0.15, 1.45], [1.45, 1.45]]) {
          if (rnd() < 0.2) continue;
          // Nothing tall in front of the road, where it would hide the traffic.
          const max = gy >= 0 ? 0.35 + gy * 0.25 : 0.8 + Math.min(-gy, 4) * 0.6;
          plots.push({ x: x0 + dx, y: y0 + dy, w: 0.8 + rnd() * 0.3, d: 0.8 + rnd() * 0.3, h: 0.3 + rnd() * max, lit: rnd() });
        }
      }
    }
    // Low halls in the row of the towers, so the plots between them are not empty.
    for (let x = -reachX; x < reachX; x += 1.5)
      if (!near(x + 0.5)) plots.push({ x, y: -1.4, w: 1.1, d: 1.2, h: 0.25 + rnd() * 0.5, lit: rnd() });

    this.paintRoad(c, reachX);

    plots.sort((a, b) => a.x + a.y - (b.x + b.y));
    const towerDepths = Array.from({ length: this.stages }, (_, s) => this.towerX(s) - 1);
    let next = 0;
    for (const b of plots) {
      while (next < this.stages && towerDepths[next] < b.x + b.y) this.paintTower(c, next++);
      this.paintBlock(c, b, rnd);
    }
    while (next < this.stages) this.paintTower(c, next++);

    // Fade the edges into the page.
    c.globalCompositeOperation = 'destination-out';
    for (const [x0, y0, x1, y1] of [[0, 0, 0, this.h * 0.3], [0, this.h, 0, this.h * 0.8], [0, 0, this.w * 0.14, 0], [this.w, 0, this.w * 0.9, 0]]) {
      const g = c.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, this.w, this.h);
    }
    c.globalCompositeOperation = 'source-over';
  }

  private paintRoad(c: Ctx, reach: number) {
    const strip = (y0: number, y1: number, fill: string) =>
      this.quad(c, [this.p(-reach, y0), this.p(reach, y0), this.p(reach, y1), this.p(-reach, y1)], fill);
    strip(ROAD.from - 0.22, ROAD.to + 0.22, this.pal.kerb);
    strip(ROAD.from, ROAD.to, this.pal.road);
    const line = (y: number, color: string, width: number, dash: number[] = []) => {
      c.beginPath();
      c.moveTo(...this.p(-reach, y));
      c.lineTo(...this.p(reach, y));
      c.strokeStyle = color;
      c.lineWidth = width;
      c.setLineDash(dash);
      c.stroke();
      c.setLineDash([]);
    };
    const mid = (ROAD.from + ROAD.to) / 2;
    line(ROAD.from, this.pal.edge, Math.max(1, this.u * 0.035));
    line(ROAD.to, this.pal.edge, Math.max(1, this.u * 0.035));
    line(mid, this.pal.dash, Math.max(1, this.u * 0.04), [this.u * 0.45, this.u * 0.4]);
    // Direction arrows painted on the lanes, half way between two towers.
    for (let s = 0; s < this.stages - 1; s++) {
      const x = (this.towerX(s) + this.towerX(s + 1)) / 2;
      this.arrow(c, x, LANE.F, 1, `rgba(${this.pal.F.glow},.55)`);
      this.arrow(c, x, LANE.B, -1, `rgba(${this.pal.B.glow},.55)`);
    }
  }

  private arrow(c: Ctx, x: number, y: number, dir: 1 | -1, fill: string) {
    const a = (dx: number, dy: number) => this.p(x + dx * dir, y + dy);
    c.beginPath();
    for (const [i, q] of [a(-0.55, -0.07), a(0.15, -0.07), a(0.15, -0.24), a(0.6, 0), a(0.15, 0.24), a(0.15, 0.07), a(-0.55, 0.07)].entries())
      i ? c.lineTo(...q) : c.moveTo(...q);
    c.fillStyle = fill;
    c.fill();
  }

  private paintBlock(c: Ctx, b: { x: number; y: number; w: number; d: number; h: number; lit: number }, rnd: () => number) {
    const [, sy] = this.p(b.x, b.y);
    const far = Math.max(0, Math.min(1, 1 - sy / this.h));
    const shade = (v: number) => this.pal.block(v, far);
    this.box(c, b.x, b.y, 0, b.w, b.d, b.h, shade(12), shade(2), shade(-7));
    // A few warm-white windows. They are deliberately dim: only GPUs carry colour.
    const rows = Math.floor(b.h / 0.32);
    for (let r = 0; r < rows; r++)
      for (let k = 0; k < 3; k++) {
        if (rnd() > 0.14 + b.lit * 0.3) continue;
        const z = 0.14 + r * 0.32;
        const x = b.x + 0.12 + k * ((b.w - 0.2) / 3);
        const y1 = b.y + b.d;
        this.quad(c, [this.p(x, y1, z), this.p(x + 0.14, y1, z), this.p(x + 0.14, y1, z + 0.14), this.p(x, y1, z + 0.14)], this.pal.lamp(rnd()));
      }
  }

  private paintTower(c: Ctx, s: number) {
    const x = this.towerX(s) - 1;
    // Plaza, plinth and body.
    this.box(c, x - 0.35, -2.35, 0, 2.7, 2.6, 0.1, ...this.pal.plinth);
    this.box(c, x + 2.5, -1.5, 0, 1.35, 1.4, 0.08, ...this.pal.pad);
    this.box(c, x, -2, 0.1, 2, 2, TOWER_H - 0.1, ...this.pal.tower);
    // Roof: a heat sink, so the building reads as a chip.
    this.box(c, x + 0.2, -1.8, TOWER_H, 1.6, 1.6, 0.1, ...this.pal.roof);
    for (let i = 0; i < 5; i++) this.box(c, x + 0.3 + i * 0.3, -1.7, TOWER_H + 0.1, 0.13, 1.4, 0.32, ...this.pal.fin);
    // Edge light in the site violet.
    c.strokeStyle = this.pal.outline;
    c.lineWidth = Math.max(1, this.u * 0.035);
    c.beginPath();
    c.moveTo(...this.p(x, 0, TOWER_H));
    c.lineTo(...this.p(x + 2, 0, TOWER_H));
    c.lineTo(...this.p(x + 2, -2, TOWER_H));
    c.stroke();
    c.beginPath();
    c.moveTo(...this.p(x + 2, 0, 0.1));
    c.lineTo(...this.p(x + 2, 0, TOWER_H));
    c.strokeStyle = this.pal.corner;
    c.stroke();
    // Dark windows.
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) this.windowPair(c, s, r, k, ...this.pal.windowOff);
  }

  // ---- moving layer ---------------------------------------------------------------------------

  private draw() {
    if (!this.w) return;
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.drawImage(this.layer, 0, 0);
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const { towers, vehicles, focus } = this.state;
    towers.forEach((tower, s) => {
      if (tower.job) this.lightTower(c, s, tower.job.kind, tower.job.progress);
      this.cubes(c, s, tower.held.length);
    });
    // Cars nearer to the viewer are painted last.
    [...vehicles]
      .sort((a, b) => LANE[a.kind] - LANE[b.kind] || a.progress - b.progress)
      .forEach((v) => this.vehicle(c, v, focus?.link === v.link && focus.kind === v.kind && focus.mb === v.mb));
    towers.forEach((tower, s) => this.label(c, s, tower.job, focus?.stage === s));
  }

  private lightTower(c: Ctx, s: number, kind: Kind, progress: number) {
    const col = this.pal[kind];
    const x = this.towerX(s);
    const size = 7.5 * this.u;
    const [gx, gy] = this.p(x, -1, TOWER_H * 0.45);
    c.globalCompositeOperation = this.pal.glow.mode;
    c.globalAlpha = this.pal.glow.tower;
    c.drawImage(this.glow[kind], gx - size / 2, gy - size / 2, size, size);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    // Forward work climbs the building, backward work comes back down.
    const lit = progress * ROWS;
    for (let i = 0; i < ROWS; i++) {
      const row = kind === 'F' ? i : ROWS - 1 - i;
      const on = Math.min(1, Math.max(0, lit - i + 0.6));
      if (on <= 0) break;
      c.globalAlpha = on;
      for (let k = 0; k < COLS; k++) this.windowPair(c, s, row, k, col.light, col.base);
    }
    c.globalAlpha = 1;
  }

  private windowPair(c: Ctx, s: number, row: number, k: number, left: string, right: string) {
    const x0 = this.towerX(s) - 1;
    const z = 0.55 + row * 0.5;
    const a = 0.17 + k * 0.44;
    const w = 0.32;
    const h = 0.3;
    this.quad(c, [this.p(x0 + a, 0, z), this.p(x0 + a + w, 0, z), this.p(x0 + a + w, 0, z + h), this.p(x0 + a, 0, z + h)], left);
    this.quad(c, [this.p(x0 + 2, -a, z), this.p(x0 + 2, -a - w, z), this.p(x0 + 2, -a - w, z + h), this.p(x0 + 2, -a, z + h)], right);
  }

  /** Activations held in memory: glowing cubes stacked beside the tower. */
  private cubes(c: Ctx, s: number, n: number) {
    const x = this.towerX(s) + 1.62;
    const size = 0.5;
    const slots: [number, number, number][] = [];
    for (let z = 0; z < 4; z++) for (const [dx, dy] of [[0, 0], [0.62, 0], [0, 0.62], [0.62, 0.62]]) slots.push([dx, dy, z]);
    for (const [dx, dy, z] of slots.slice(0, n))
      this.box(c, x + dx, -1.36 + dy, 0.1 + z * 0.56, size, size, size, ...this.pal.cube);
  }

  private vehicle(c: Ctx, v: VehicleState, focused: boolean) {
    const col = this.pal[v.kind];
    const dir = v.kind === 'F' ? 1 : -1;
    const from = this.towerX(v.kind === 'F' ? v.link : v.link + 1);
    const to = this.towerX(v.kind === 'F' ? v.link + 1 : v.link);
    const x = from + (to - from) * v.progress - dir * v.queue * 1.5;
    const y = LANE[v.kind];

    if (!v.queue) {
      const tail = Math.min(3.2, Math.abs(x - from));
      const a = this.p(x - dir * tail, y);
      const b = this.p(x, y);
      const g = c.createLinearGradient(...a, ...b);
      g.addColorStop(0, `rgba(${col.glow},0)`);
      g.addColorStop(1, `rgba(${col.glow},.75)`);
      c.strokeStyle = g;
      c.lineWidth = this.u * 0.28;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(...a);
      c.lineTo(...b);
      c.stroke();
    }
    const [gx, gy] = this.p(x, y, 0.2);
    const size = this.u * (focused ? 5 : 3.2);
    c.globalCompositeOperation = this.pal.glow.mode;
    c.globalAlpha = this.pal.glow.vehicle;
    c.drawImage(this.glow[v.kind], gx - size / 2, gy - size / 2, size, size);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';

    let top: number;
    if (v.kind === 'F') {
      // Activations travel in a tall box truck.
      this.box(c, x - 0.75, y - 0.32, 0.1, 1.1, 0.64, 0.78, col.light, col.base, col.dark);
      this.box(c, x + 0.38, y - 0.3, 0.1, 0.36, 0.6, 0.5, ...this.pal.cab);
      top = 1.1;
    } else {
      // Gradients travel in a low car with a small cabin.
      this.box(c, x - 0.62, y - 0.28, 0.08, 1.24, 0.56, 0.24, col.light, col.base, col.dark);
      this.box(c, x - 0.28, y - 0.22, 0.32, 0.62, 0.44, 0.22, ...this.pal.cabin);
      top = 0.75;
    }
    const [lx, ly] = this.p(x, y, top);
    this.tag(c, lx, ly - this.u * 0.12, v.kind + (v.mb + 1), v.kind, focused);
  }

  /** Name of a vehicle: a pill for activations, a pointed tag for gradients. */
  private tag(c: Ctx, x: number, y: number, text: string, kind: Kind, focused: boolean) {
    const size = Math.max(11, Math.min(22, this.u * 0.55));
    c.font = `600 ${size}px "Space Grotesk", system-ui, sans-serif`;
    const w = c.measureText(text).width + size * 0.9;
    const h = size * 1.4;
    c.beginPath();
    c.roundRect(x - w / 2, y - h, w, h, kind === 'F' ? h / 2 : 3);
    c.fillStyle = this.pal.halo;
    c.fill();
    c.strokeStyle = focused ? this.pal.strong : this.pal[kind].base;
    c.lineWidth = focused ? 2.5 : 1.5;
    c.stroke();
    c.fillStyle = this.pal.ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, x, y - h / 2 + 0.5);
  }

  private label(c: Ctx, s: number, job: { kind: Kind; mb: number } | null, focused: boolean) {
    const [x, y] = this.p(this.towerX(s), -1, TOWER_H + 0.75);
    const size = Math.max(12, Math.min(26, this.u * 0.62));
    const status = job ? `${job.kind === 'F' ? 'Forward' : 'Backward'} ${job.mb + 1}` : 'Waiting';
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.lineJoin = 'round';
    c.strokeStyle = this.pal.halo;
    c.lineWidth = size * 0.4;
    const write = (text: string, dy: number, font: string, fill: string) => {
      c.font = font;
      c.strokeText(text, x, y - dy);
      c.fillStyle = fill;
      c.fillText(text, x, y - dy);
    };
    const family = '"Space Grotesk", system-ui, sans-serif';
    write(`GPU ${s + 1}`, size * 1.15, `700 ${size}px ${family}`, focused ? this.pal.strong : this.pal.ink);
    write(status, 0, `500 ${size * 0.86}px ${family}`, job ? this.pal[job.kind].text : this.pal.muted);
  }

  // ---- shapes ---------------------------------------------------------------------------------

  private quad(c: Ctx, pts: P[], fill: string, stroke?: string) {
    c.beginPath();
    pts.forEach((q, i) => (i ? c.lineTo(...q) : c.moveTo(...q)));
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = 1;
      c.stroke();
    }
  }

  private box(c: Ctx, x: number, y: number, z: number, w: number, d: number, h: number, top: string, left: string, right: string) {
    const X = x + w;
    const Y = y + d;
    const Z = z + h;
    this.quad(c, [this.p(x, Y, z), this.p(X, Y, z), this.p(X, Y, Z), this.p(x, Y, Z)], left);
    this.quad(c, [this.p(X, Y, z), this.p(X, y, z), this.p(X, y, Z), this.p(X, Y, Z)], right);
    this.quad(c, [this.p(x, y, Z), this.p(X, y, Z), this.p(X, Y, Z), this.p(x, Y, Z)], top);
  }
}

function glowSprite(rgb: string) {
  const s = document.createElement('canvas');
  s.width = s.height = 128;
  const c = s.getContext('2d')!;
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, `rgba(${rgb},.55)`);
  g.addColorStop(0.5, `rgba(${rgb},.16)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  return s;
}
