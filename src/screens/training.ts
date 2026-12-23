import { cityAt } from '../city/state';
import { type ScheduleName, type Simulation, run } from '../engine/pipeline';
import { MESSAGE, PASS_MS, SPEEDS, insight, maxHeld, trainingConfig } from '../engine/training';
import { el, reducedMotion } from '../ui/dom';
import { Player } from '../ui/player';
import { type Selection, Timeline, explain } from '../ui/timeline';
import type { Ctx, Screen } from './types';

const SCHEDULES: [ScheduleName, string][] = [
  ['serial', 'One at a time'],
  ['gpipe', 'All forward first'],
  ['1f1b', '1F1B'],
];
const speedName = (g: number) => (g === Infinity ? 'Ideal, transfers are free' : `${g} Gb/s`);

export function training(ctx: Ctx): Screen {
  let name: ScheduleName = '1f1b';
  let stages = 2;
  let mb = 4;
  let speed = SPEEDS.indexOf(100);
  let sim!: Simulation;
  let selected: Selection | null = null;

  const timeline = new Timeline();
  const play = el('button', { class: 'k-btn ghost', id: 'play', onclick: () => player.toggle() }, 'Play');
  const detail = el('p', { class: 'detail', role: 'status', 'aria-live': 'polite' });
  const table = el('details', { class: 'astext' }, el('summary', {}, 'Timeline as text'), el('div', { class: 'scroll' }));
  const stats = { time: el('strong'), idle: el('strong'), held: el('strong') };
  const note = el('p', { class: 'insight' });

  const player = new Player(() => 12, (t, playing) => {
    timeline.setTime(t);
    if (playing) timeline.follow();
    play.textContent = playing ? 'Pause' : t > 0 && t < player.end ? 'Continue' : 'Play';
    const focus = selected
      ? { stage: selected.type === 'job' ? selected.item.stage : undefined, link: selected.type === 'transfer' ? selected.item.link : undefined, kind: selected.item.kind, mb: selected.item.mb }
      : undefined;
    ctx.city.show({ ...cityAt(sim, t), focus });
  });

  const drawTimeline = () =>
    timeline.set(sim, {
      span: sim.makespan,
      unit: 'ms',
      label: 'Timeline of the schedule',
      selected,
      minBlock: ctx.presenting() ? undefined : 18,
      onSelect: (s) => {
        selected = s;
        player.pause();
        detail.textContent = s ? explain(s) : '';
        drawTimeline();
        // Jump to the moment the block or vehicle is half way, so the city shows it.
        if (s) player.seek(s.type === 'job' ? (s.item.start + s.item.end) / 2 : (s.item.start + s.item.arrive) / 2);
        else player.seek(player.t);
      },
      onSeek: (t) => {
        player.pause();
        player.seek(t);
      },
    });

  function update(autoplay = true) {
    const cfg = trainingConfig(stages, mb, SPEEDS[speed]);
    sim = run(name, cfg);
    selected = null;
    detail.textContent = 'Tap a block or an arrow to see what it does.';
    drawTimeline();
    stats.time.textContent = `${Math.round(sim.makespan)} ms`;
    stats.idle.textContent = `${Math.round(sim.idle * 100)}%`;
    stats.held.textContent = String(maxHeld(sim));
    note.textContent = insight(cfg, name);
    mbOut.textContent = String(mb);
    speedOut.textContent = speedName(SPEEDS[speed]);
    mbInput.value = String(mb);
    speedInput.value = String(speed);
    speedInput.setAttribute('aria-valuetext', speedName(SPEEDS[speed]));
    for (const g of [scheduleGroup, stageGroup]) for (const b of g.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.value === (g === stageGroup ? String(stages) : name)));
    fillTable();
    timeline.node.parentElement!.scrollLeft = 0;
    player.load(sim.makespan);
    if (autoplay && !reducedMotion()) player.play();
    else player.seek(sim.makespan * 0.35);
  }

  function fillTable() {
    const f = (n: number) => String(Math.round(n * 10) / 10);
    const body = sim.jobs.map((j) =>
      el('tr', {}, el('td', {}, `GPU ${j.stage + 1}`), el('td', {}, `${j.kind === 'F' ? 'Forward' : 'Backward'} ${j.mb + 1}`), el('td', {}, f(j.start)), el('td', {}, f(j.end))));
    table.lastElementChild!.replaceChildren(
      el('table', {}, el('thead', {}, el('tr', {}, ...['GPU', 'Job', 'Start, ms', 'End, ms'].map((h) => el('th', { scope: 'col' }, h)))), el('tbody', {}, ...body)));
  }

  const group = (label: string, options: [string, string][], pick: (v: string) => void) =>
    el('div', { class: 'segmented', role: 'group', 'aria-label': label },
      ...options.map(([value, text]) => el('button', { value, onclick: () => { pick(value); update(); } }, text)));
  const scheduleGroup = group('Schedule', SCHEDULES, (v) => (name = v as ScheduleName));
  const stageGroup = group('Number of GPUs', [['2', '2'], ['3', '3'], ['4', '4']], (v) => (stages = +v));
  const mbOut = el('output', { for: 'mb' });
  const mbInput = el('input', { id: 'mb', type: 'range', min: 1, max: 8, step: 1, oninput: () => { mb = +mbInput.value; update(); } });
  const speedOut = el('output', { for: 'speed' });
  const speedInput = el('input', { id: 'speed', type: 'range', min: 0, max: SPEEDS.length - 1, step: 1, oninput: () => { speed = +speedInput.value; update(); } });

  ctx.chart.append(el('div', { class: 'scroll', onscroll: () => timeline.pinNames() }, timeline.node), el('div', { class: 'under' }, play, detail));
  ctx.panel.append(
    scheduleGroup,
    el('div', { class: 'sliders' },
      el('div', { class: 'field' }, el('label', { for: 'mb' }, 'Micro-batches'), mbOut, mbInput),
      el('div', { class: 'field' }, el('label', { for: 'speed' }, 'Network speed'), speedOut, speedInput),
      el('div', { class: 'field inline' }, el('span', {}, 'GPUs'), stageGroup)),
    el('dl', { class: 'stats' },
      el('div', {}, el('dt', {}, 'Total time'), el('dd', {}, stats.time)),
      el('div', {}, el('dt', {}, 'GPU time spent waiting'), el('dd', {}, stats.idle)),
      el('div', {}, el('dt', {}, 'Peak micro-batches held'), el('dd', {}, stats.held))),
    note,
    el('div', { class: 'row' }, el('button', { class: 'k-btn primary', id: 'to-formula', onclick: ctx.next }, 'Is a formula enough?')),
    el('details', { class: 'assumptions' }, el('summary', {}, 'What this model assumes'),
      el('p', {}, `Every forward and backward pass takes ${PASS_MS} ms. One transfer is ${MESSAGE.sequences} sequences × ${MESSAGE.tokens.toLocaleString('en')} tokens × ${MESSAGE.hidden.toLocaleString('en')} values × ${MESSAGE.bytesPerValue} bytes, about 67 MB. These are example values, not measurements.`),
      el('p', {}, 'Each direction of a road carries one message at a time, and a GPU keeps computing while it sends. There are no packets, no congestion and no other traffic. Simulating those is the job of ns-3 in the project itself.')),
    table,
  );
  update(false);
  let started = false;
  return {
    space: () => player.toggle(),
    visible: (yes) => {
      if (!yes) return player.pause();
      if (started || reducedMotion() || ctx.presenting()) return;
      started = true;
      player.seek(0);
      player.play();
    },
    destroy: () => player.pause(),
  };
}
