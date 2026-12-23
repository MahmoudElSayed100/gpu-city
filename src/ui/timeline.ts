import type { PlacedJob, Simulation, Transfer } from '../engine/pipeline';
import { svg } from './dom';

export type Selection = { type: 'job'; item: PlacedJob } | { type: 'transfer'; item: Transfer };

export interface TimelineOptions {
  /** Time at the right edge. Two timelines with the same span can be compared by eye. */
  span: number;
  unit: 'ms' | 'steps';
  label: string;
  selected?: Selection | null;
  onSelect?: (s: Selection | null) => void;
  onSeek?: (t: number) => void;
  /** Narrowest block in pixels. The chart gets wider than its box and scrolls when it needs to. */
  minBlock?: number;
}

const same = (a: Selection | null | undefined, b: Selection) =>
  !!a && a.type === b.type && a.item.kind === b.item.kind && a.item.mb === b.item.mb &&
  (a.type === 'job' ? a.item.stage === (b.item as PlacedJob).stage : a.item.link === (b.item as Transfer).link);

/** An exact Gantt chart: one row per GPU, with the transfers drawn between the rows. */
export class Timeline {
  readonly node: SVGSVGElement;
  private playhead = svg('line', { class: 'playhead' });
  private x = (_: number) => 0;
  private sim?: Simulation;
  private opts?: TimelineOptions;
  private width = 0;
  private time: number | null = null;
  private names: SVGElement[] = [];

  constructor(private compact = false) {
    this.node = svg('svg', { class: 'timeline', role: 'group' }) as SVGSVGElement;
    new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width);
      if (w && w !== this.width) {
        this.width = w;
        // Drawing sets the height, which would observe itself again within the same frame.
        requestAnimationFrame(() => this.render());
      }
    }).observe(this.node);
    this.node.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      const all = [...this.node.querySelectorAll<SVGElement>('[data-hit]')];
      const at = all.indexOf(document.activeElement as unknown as SVGElement);
      if (at < 0) return;
      e.preventDefault();
      e.stopPropagation();
      all[(at + step + all.length) % all.length].focus();
    });
  }

  set(sim: Simulation, opts: TimelineOptions) {
    this.sim = sim;
    this.opts = opts;
    this.node.setAttribute('aria-label', opts.label);
    const shortest = Math.min(...sim.jobs.map((j) => j.end - j.start));
    this.node.style.minWidth = opts.minBlock && sim.jobs.length ? `${Math.ceil(60 + (opts.span / shortest) * opts.minBlock)}px` : '';
    this.render();
  }

  setTime(t: number | null) {
    this.time = t;
    this.playhead.style.display = t === null ? 'none' : '';
    if (t !== null) this.playhead.style.transform = `translateX(${this.x(t)}px)`;
  }

  /** Scrolls a long chart so that the playhead stays in view. */
  follow() {
    const box = this.node.parentElement;
    if (!box || this.time === null || box.scrollWidth <= box.clientWidth + 1) return;
    const at = this.x(this.time) - box.scrollLeft;
    if (at > box.clientWidth * 0.8 || at < box.clientWidth * 0.2) box.scrollLeft = this.x(this.time) - box.clientWidth * 0.3;
  }

  /** Keeps the GPU names in view while a long chart scrolls under them. */
  pinNames() {
    const by = this.node.parentElement?.scrollLeft ?? 0;
    for (const n of this.names) n.setAttribute('transform', `translate(${by} 0)`);
  }

  private render() {
    const { sim, opts, width } = this;
    if (!sim || !opts || !width) return;
    const css = getComputedStyle(this.node);
    const row = parseFloat(css.lineHeight) || 32;
    const fs = parseFloat(css.fontSize) || 13;
    const p = sim.config.stages;
    const gap = this.compact ? row * 0.35 : row * 0.72;
    const left = fs * 3.7;
    const right = 6;
    const axis = fs * 1.9;
    const height = p * row + (p - 1) * gap + axis;
    const span = Math.max(opts.span, 1e-9);
    const x = (t: number) => left + (t / span) * (width - left - right);
    this.x = x;
    const y = (s: number) => s * (row + gap);
    const focused = (document.activeElement as SVGElement | null)?.getAttribute?.('data-hit');

    this.node.setAttribute('viewBox', `0 0 ${width} ${height}`);
    this.node.style.height = `${height}px`;
    this.node.replaceChildren();
    const add = (n: SVGElement) => (this.node.append(n), n);

    const id = this.compact ? 'idle-c' : 'idle';
    add(svg('defs', {}, svg('pattern', { id, width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
      svg('rect', { width: 7, height: 7, class: 'idle-bg' }), svg('rect', { width: 1.5, height: 7, class: 'idle-line' }))));

    if (opts.onSeek) {
      const surface = add(svg('rect', { x: left, y: 0, width: width - left - right, height, fill: 'transparent', class: 'seek' }));
      const seek = (e: PointerEvent) => {
        const box = this.node.getBoundingClientRect();
        opts.onSeek!(((e.clientX - box.left - left) / (width - left - right)) * span);
      };
      // On a chart that scrolls, a drag scrolls and a tap seeks.
      const box = this.node.parentElement;
      const scrolls = !!box && box.scrollWidth > box.clientWidth + 1;
      surface.classList.toggle('scrolls', scrolls);
      if (scrolls) surface.addEventListener('click', (e) => seek(e as PointerEvent));
      else surface.addEventListener('pointerdown', (e) => {
        (surface as SVGElement).setPointerCapture((e as PointerEvent).pointerId);
        seek(e as PointerEvent);
      });
      if (!scrolls) surface.addEventListener('pointermove', (e) => (e as PointerEvent).buttons && seek(e as PointerEvent));
    }

    for (let s = 0; s < p; s++) {
      add(svg('rect', { x: x(0), y: y(s) + 1, width: x(span) - x(0), height: row - 2, class: 'idle-bg', 'pointer-events': 'none' }));
      // Hatching shows through wherever no job covers it: that is idle time.
      if (sim.makespan) add(svg('rect', { x: x(0), y: y(s) + 1, width: x(sim.makespan) - x(0), height: row - 2, fill: `url(#${id})`, 'pointer-events': 'none' }));
    }

    const hits: { t: number; node: SVGElement }[] = [];
    const interactive = (node: SVGElement, sel: Selection, name: string) => {
      if (!opts.onSelect) return;
      const key = `${sel.type}${sel.type === 'job' ? sel.item.stage : sel.item.link}${sel.item.kind}${sel.item.mb}`;
      node.setAttribute('data-hit', key);
      node.setAttribute('role', 'button');
      node.setAttribute('aria-label', name);
      node.setAttribute('aria-pressed', String(same(opts.selected, sel)));
      const pick = () => opts.onSelect!(same(opts.selected, sel) ? null : sel);
      node.addEventListener('click', pick);
      node.addEventListener('keydown', (e) => {
        const k = (e as KeyboardEvent).key;
        if (k !== 'Enter' && k !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        pick();
      });
      hits.push({ t: sel.item.start, node });
    };

    for (const t of sim.transfers) {
      const down = t.kind === 'F';
      const y0 = down ? y(t.link) + row : y(t.link + 1);
      const y1 = down ? y(t.link + 1) : y(t.link) + row;
      const g = svg('g', { class: `transfer ${t.kind}${same(opts.selected, { type: 'transfer', item: t }) ? ' on' : ''}` });
      const line = { x1: x(t.start), y1: y0, x2: x(t.arrive), y2: y1 };
      if (!this.compact) g.append(svg('line', { ...line, class: 'hit' }));
      g.append(svg('line', { ...line, class: 'wire' }));
      // Arrow head, so the direction does not depend on colour.
      const a = Math.atan2(y1 - y0, x(t.arrive) - x(t.start));
      const r = Math.min(7, gap * 0.4);
      const tip = [x(t.arrive), y1];
      const wing = (d: number) => `${tip[0] - r * Math.cos(a + d)},${tip[1] - r * Math.sin(a + d)}`;
      g.append(svg('polygon', { points: `${tip.join()} ${wing(0.5)} ${wing(-0.5)}`, class: 'head' }));
      interactive(g, { type: 'transfer', item: t }, `${down ? 'Activations' : 'Gradients'} of micro-batch ${t.mb + 1}, GPU ${down ? t.link + 1 : t.link + 2} to GPU ${down ? t.link + 2 : t.link + 1}`);
      add(g);
    }

    for (const j of sim.jobs) {
      const x0 = x(j.start) + 0.75;
      const x1 = x(j.end) - 0.75;
      const w = x1 - x0;
      const y0 = y(j.stage) + 1;
      const y1 = y(j.stage) + row - 1;
      const ym = (y0 + y1) / 2;
      const c = Math.min(row * 0.24, w * 0.3);
      // Forward blocks point right, backward blocks point left.
      const points = j.kind === 'F'
        ? `${x0},${y0} ${x1 - c},${y0} ${x1},${ym} ${x1 - c},${y1} ${x0},${y1}`
        : `${x1},${y0} ${x0 + c},${y0} ${x0},${ym} ${x0 + c},${y1} ${x1},${y1}`;
      const g = svg('g', { class: `job ${j.kind}${same(opts.selected, { type: 'job', item: j }) ? ' on' : ''}` }, svg('polygon', { points }));
      const text = w > fs * 1.75 ? j.kind + (j.mb + 1) : w > fs * 0.85 ? String(j.mb + 1) : '';
      if (text) g.append(svg('text', { x: (x0 + x1) / 2 + (j.kind === 'F' ? -c / 3 : c / 3), y: ym, 'font-size': Math.min(fs, row * 0.5), class: 'block' }, text));
      interactive(g, { type: 'job', item: j }, `${j.kind}${j.mb + 1}: ${j.kind === 'F' ? 'Forward' : 'Backward'} ${j.mb + 1} on GPU ${j.stage + 1}`);
      add(g);
    }

    // Axis.
    const base = height - axis;
    const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000].find((n) => (n / span) * (width - left) > fs * 3.4) ?? 5000;
    for (let t = 0; t <= span + 1e-9; t += nice) {
      add(svg('line', { x1: x(t), x2: x(t), y1: base + 2, y2: base + 6, class: 'tick' }));
      add(svg('text', { x: x(t), y: height - 3, 'font-size': fs * 0.85, class: 'tick-label', 'text-anchor': t === 0 ? 'start' : x(t) > width - fs * 2 ? 'end' : 'middle' }, String(t)));
    }
    add(svg('text', { x: 0, y: height - 3, 'font-size': fs * 0.85, class: 'tick-label' }, opts.unit));

    this.names = [];
    for (let s = 0; s < p; s++)
      this.names.push(add(svg('g', {},
        svg('rect', { x: 0, y: y(s), width: left - 2, height: row, class: 'lane-bg' }),
        svg('text', { x: 0, y: y(s) + row / 2, class: 'lane', 'font-size': fs }, `GPU ${s + 1}`))));
    this.pinNames();

    this.playhead.setAttribute('y1', '0');
    this.playhead.setAttribute('y2', String(base));
    add(this.playhead);
    this.setTime(this.time);

    // One tab stop for the whole chart, arrow keys inside it, in time order.
    hits.sort((a, b) => a.t - b.t).forEach((h, i) => h.node.setAttribute('tabindex', i === 0 ? '0' : '-1'));
    if (focused) this.node.querySelector<SVGElement>(`[data-hit="${focused}"]`)?.focus();
  }
}

const fmt = (n: number) => (Math.abs(n) < 0.05 ? '0' : n.toFixed(n < 10 && n % 1 > 0.05 ? 1 : 0));

/** One sentence about a job or a transfer, computed from the schedule. */
export function explain(s: Selection): string {
  const n = s.item.mb + 1;
  if (s.type === 'transfer') {
    const t = s.item;
    const [a, b] = t.kind === 'F' ? [t.link + 1, t.link + 2] : [t.link + 2, t.link + 1];
    const what = t.kind === 'F' ? 'activations' : 'gradients';
    const wait = t.start - t.ready;
    const time = t.arrive - t.start;
    return `GPU ${a} sends the ${what} of micro-batch ${n} to GPU ${b}` +
      (time < 0.05 ? ', instantly in this ideal network.' : `, which takes ${fmt(time)} ms${wait > 0.05 ? ` after waiting ${fmt(wait)} ms for the road to clear` : ''}.`);
  }
  const j = s.item;
  const wait = j.start - j.free;
  const missing = j.kind === 'F' ? 'activations' : 'gradients';
  const from = j.kind === 'F' ? j.stage : j.stage + 2;
  const what = j.kind === 'F' ? 'forward' : 'backward';
  const stored = j.kind === 'F' ? ' and keeps its activations in memory' : ' and frees its activations';
  return `GPU ${j.stage + 1} runs ${what} ${n}${stored}` +
    (wait > 0.05 ? `, after waiting ${fmt(wait)} ms for ${missing} from GPU ${from}.` : ', without waiting.');
}
