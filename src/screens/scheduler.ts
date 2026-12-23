import { cityAt } from '../city/state';
import { type Move, ROUND, compare, isDone, nextMb, simulateMoves, whyNot } from '../engine/game';
import { type Kind, type PlacedJob, type Transfer, ordersFor, run, simulate } from '../engine/pipeline';
import { el, reducedMotion } from '../ui/dom';
import { Timeline } from '../ui/timeline';
import type { Ctx, Screen } from './types';

const KEYS: Record<string, Move> = {
  a: { stage: 0, kind: 'F' }, s: { stage: 0, kind: 'B' }, k: { stage: 1, kind: 'F' }, l: { stage: 1, kind: 'B' },
};
const keyFor = (m: Move) => Object.keys(KEYS).find((k) => KEYS[k].stage === m.stage && KEYS[k].kind === m.kind)!.toUpperCase();

/** A legal way to click through 1F1B, one move at a time. */
function referenceMoves(): Move[] {
  const orders = ordersFor('1f1b', ROUND.stages, ROUND.microBatches);
  return simulate(ROUND, orders).jobs.map(({ stage, kind }) => ({ stage, kind }));
}

export function scheduler(ctx: Ctx): Screen {
  let moves: Move[] = [];
  let demo = 0;
  const timeline = new Timeline();
  const time = el('span');
  const waiting = el('span');
  const counted = (node: HTMLElement, n: number) => node.replaceChildren(el('strong', {}, String(n)), n === 1 ? ' step' : ' steps');
  const GOAL = 'Give each GPU 4 forward and 4 backward passes. Finish fast, and hold as few activations in memory as you can.';
  const message = el('p', { class: 'hint', role: 'status', 'aria-live': 'polite' });
  const play = el('div', { class: 'play' });
  const result = el('div', { class: 'result', tabindex: -1, hidden: true });
  const undo = el('button', { class: 'btn ghost small', onclick: () => { stopDemo(); moves.pop(); rebuild(); } }, 'Undo');
  const restart = el('button', { class: 'btn ghost small', onclick: () => reset() }, 'Start over');
  const show = el('button', { class: 'btn ghost small', id: 'demo', onclick: () => toggleDemo() }, 'Show me 1F1B');

  // --- animation: the same city view, driven by wall-clock times instead of model times ---
  let jobs: PlacedJob[] = [];
  let trips: Transfer[] = [];
  let frame = 0;
  const JOB = () => (reducedMotion() ? 1 : 420);
  const TRIP = () => (reducedMotion() ? 1 : 520);
  const arrival = (link: number, kind: Kind, mb: number) => trips.find((t) => t.link === link && t.kind === kind && t.mb === mb)?.arrive ?? 0;
  const addAnimation = ({ stage, kind }: Move, mb: number, now: number) => {
    const free = Math.max(0, ...jobs.filter((j) => j.stage === stage).map((j) => j.end));
    const input = kind === 'F' ? (stage ? arrival(stage - 1, 'F', mb) : 0) : stage < ROUND.stages - 1 ? arrival(stage, 'B', mb) : 0;
    const start = Math.max(now, free, input);
    const end = start + JOB();
    jobs.push({ stage, kind, mb, start, end, free });
    const link = kind === 'F' ? stage : stage - 1;
    if (link >= 0 && link < ROUND.stages - 1) trips.push({ link, kind, mb, ready: end, start: end, arrive: end + TRIP() });
  };
  const paint = () => {
    cancelAnimationFrame(frame);
    const now = performance.now();
    ctx.city.show(cityAt({ ...simulate(ROUND, [[], []]), jobs, transfers: trips }, now));
    const last = Math.max(0, ...jobs.map((j) => j.end), ...trips.map((t) => t.arrive));
    if (now <= last) frame = requestAnimationFrame(paint);
  };

  // --- controls ---
  const controls = [0, 1].map((stage) => {
    const pips = el('span', { class: 'pips', role: 'img' }, ...Array.from({ length: ROUND.microBatches }, () => el('i')));
    const count = el('span', { class: 'count' });
    const buttons = (['F', 'B'] as Kind[]).map((kind) => {
      const label = el('span');
      const b = el('button', { class: `move ${kind}`, id: `move-${stage + 1}${kind}`, onclick: () => { stopDemo(); tap({ stage, kind }); } },
        label, el('kbd', {}, keyFor({ stage, kind })));
      return { kind, b, label };
    });
    const node = el('fieldset', { class: 'gpu' },
      el('legend', {}, `GPU ${stage + 1}`),
      el('div', { class: 'memory' }, el('span', {}, 'Memory'), pips, count),
      ...buttons.map((x) => x.b));
    return { stage, node, pips, count, buttons };
  });

  function tap(move: Move) {
    const reason = whyNot(moves, move);
    if (reason) {
      message.textContent = reason;
      message.classList.remove('nudge');
      void message.offsetWidth;
      message.classList.add('nudge');
      return;
    }
    addAnimation(move, nextMb(moves, move.stage, move.kind), performance.now());
    moves.push(move);
    message.textContent = '';
    update();
    paint();
  }

  function rebuild() {
    // Undo: keep the finished picture of the remaining moves, without replaying them.
    jobs = [];
    trips = [];
    const seen: Move[] = [];
    for (const m of moves) {
      addAnimation(m, nextMb(seen, m.stage, m.kind), -1e6);
      seen.push(m);
    }
    message.textContent = '';
    update();
    paint();
  }

  function reset() {
    stopDemo();
    moves = [];
    rebuild();
  }

  function update() {
    const sim = simulateMoves(moves);
    const done = isDone(moves);
    timeline.set(sim, { span: Math.max(10, sim.makespan), unit: 'steps', label: 'Your schedule so far' });
    timeline.setTime(null);
    counted(time, sim.makespan);
    counted(waiting, sim.jobs.reduce((n, j) => n + j.start - j.free, 0));
    undo.disabled = restart.disabled = moves.length === 0;
    for (const { stage, pips, count, buttons } of controls) {
      const held = nextMb(moves, stage, 'F') - nextMb(moves, stage, 'B');
      const peak = sim.peakHeld[stage];
      [...pips.children].forEach((p, i) => (p.className = i < held ? 'on' : i < peak ? 'peak' : ''));
      pips.setAttribute('aria-label', `holds ${held} micro-batches, peak ${peak}`);
      count.textContent = peak ? `peak ${peak}` : '';
      for (const { kind, b, label } of buttons) {
        const n = nextMb(moves, stage, kind) + 1;
        const word = kind === 'F' ? 'Forward' : 'Backward';
        label.textContent = n > ROUND.microBatches ? `${word} done` : `${word} ${n}`;
        const blocked = whyNot(moves, { stage, kind }) !== null;
        b.setAttribute('aria-disabled', String(blocked));
      }
    }
    if (!message.textContent) message.textContent = GOAL;
    play.hidden = done;
    result.hidden = !done;
    if (done) showResult();
    else result.replaceChildren();
  }

  function showResult() {
    const c = compare(moves);
    // After the demonstration there is no player to judge, so compare 1F1B with the obvious alternative.
    const demonstrated = demo === referenceMoves().length;
    const rival = demonstrated ? run('gpipe', ROUND) : c.reference;
    const rivalName = demonstrated ? 'All forward first' : '1F1B';
    const peak = Math.max(...c.mine.peakHeld);
    const other = new Timeline(true);
    const span = Math.max(c.mine.makespan, rival.makespan);
    const pct = (x: number) => `${Math.round(x * 100)}%`;
    const cell = (a: string, b: string, name: string) => el('tr', {}, el('th', { scope: 'row' }, name), el('td', {}, a), el('td', {}, b));
    result.replaceChildren(
      el('h2', {}, demonstrated ? 'This is 1F1B.' : c.title),
      el('p', {}, demonstrated
        ? `It takes ${c.mine.makespan} steps and never holds more than ${peak} micro-batches on a GPU. Running all forward passes first takes just as long, but holds ${Math.max(...rival.peakHeld)}. The gain is memory, not time.`
        : c.text),
      el('table', { class: 'versus' },
        el('thead', {}, el('tr', {}, el('td'), el('th', { scope: 'col' }, demonstrated ? '1F1B' : 'You'), el('th', { scope: 'col' }, rivalName))),
        el('tbody', {},
          cell(`${c.mine.makespan} steps`, `${rival.makespan} steps`, 'Time'),
          cell(pct(c.mine.idle), pct(rival.idle), 'GPU time spent waiting'),
          cell(c.mine.peakHeld.join(' and '), rival.peakHeld.join(' and '), 'Peak held, GPU 1 and 2'))),
      el('div', { class: 'other' }, el('p', { class: 'small' }, `${rivalName} on the same round`), other.node),
      el('div', { class: 'row' },
        el('button', { class: 'btn', id: 'to-training', onclick: ctx.next }, 'Change the training'),
        el('button', { class: 'btn ghost', id: 'again', onclick: () => reset() }, 'Play again')),
    );
    other.set(rival, { span, unit: 'steps', label: `${rivalName} on the same round` });
    other.setTime(null);
    if (!ctx.presenting()) result.focus({ preventScroll: true });
  }

  // --- demonstration ---
  let timer = 0;
  function stopDemo() {
    clearTimeout(timer);
    timer = 0;
    demo = 0;
    show.textContent = 'Show me 1F1B';
  }
  function toggleDemo() {
    if (timer) {
      clearTimeout(timer);
      timer = 0;
      show.textContent = 'Continue 1F1B';
      return;
    }
    if (!demo) reset();
    show.textContent = 'Pause';
    const step = () => {
      const all = referenceMoves();
      tap(all[demo++]);
      timer = demo < all.length ? window.setTimeout(step, 620) : 0;
    };
    step();
  }

  ctx.chart.append(timeline.node);
  play.append(
    message,
    el('div', { class: 'meters' },
      el('span', {}, 'Time ', time),
      el('span', {}, 'Waiting ', waiting)),
    ...controls.map((c) => c.node),
    el('div', { class: 'row tools' }, undo, restart, show),
  );
  ctx.panel.append(
    el('h1', {}, 'Be the scheduler'),
    play,
    result,
  );
  update();
  paint();
  return {
    space: toggleDemo,
    key: (k) => {
      const move = KEYS[k];
      if (!move || isDone(moves)) return false;
      stopDemo();
      tap(move);
      return true;
    },
    destroy: () => {
      stopDemo();
      cancelAnimationFrame(frame);
    },
  };
}

