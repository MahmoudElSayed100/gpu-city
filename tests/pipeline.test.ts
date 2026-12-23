import { describe, expect, it } from 'vitest';
import {
  type Config, type Order, type ScheduleName, heldAt, idealBubble, ordersFor, run, simulate, transferMs,
} from '../src/engine/pipeline';

const show = (o: Order) => o.map((j) => j.kind + (j.mb + 1)).join(' ');
const ideal = (stages: number, microBatches: number): Config => ({
  stages, microBatches, forward: 1, backward: 1, transfer: 0, latency: 0,
});
const names: ScheduleName[] = ['serial', 'gpipe', '1f1b'];
const grid = [2, 3, 4].flatMap((p) => [1, 2, 3, 4, 5, 6, 7, 8].map((m) => [p, m] as const));

/**
 * The control flow of Megatron-LM's forward_backward_pipelining_without_interleaving, kept line
 * by line (warm-up loop, extra receive, steady loop, cool-down loop), recording what it does.
 */
function megatronTrace(rank: number, totalStages: number, numMicrobatches: number): string[] {
  const log: string[] = [];
  const first = rank === 0;
  const last = rank === totalStages - 1;
  const tensors: number[] = [];
  const recvForward = (i: number) => { if (!first) log.push(`recvF${i + 1}`); };
  const sendForward = (i: number) => { if (!last) log.push(`sendF${i + 1}`); };
  const recvBackward = (i: number) => { if (!last) log.push(`recvB${i + 1}`); };
  const sendBackward = (i: number) => { if (!first) log.push(`sendB${i + 1}`); };

  let warmup = totalStages - rank - 1;
  warmup = Math.min(warmup, numMicrobatches);
  const remaining = numMicrobatches - warmup;

  for (let i = 0; i < warmup; i++) {
    recvForward(i); log.push(`F${i + 1}`); sendForward(i); tensors.push(i);
  }
  if (remaining > 0) recvForward(warmup);
  for (let i = 0; i < remaining; i++) {
    const lastIteration = i === remaining - 1;
    const mb = i + warmup;
    log.push(`F${mb + 1}`);
    tensors.push(mb);
    const popped = tensors.shift()!;
    sendForward(mb); recvBackward(popped);
    log.push(`B${popped + 1}`);
    sendBackward(popped);
    if (!lastIteration) recvForward(mb + 1);
  }
  for (let i = 0; i < warmup; i++) {
    const popped = tensors.shift()!;
    recvBackward(popped); log.push(`B${popped + 1}`); sendBackward(popped);
  }
  return log;
}

describe('1F1B order', () => {
  it('matches the hand-written sequences for two stages', () => {
    expect(ordersFor('1f1b', 2, 1).map(show)).toEqual(['F1 B1', 'F1 B1']);
    expect(ordersFor('1f1b', 2, 4).map(show)).toEqual(['F1 F2 B1 F3 B2 F4 B3 B4', 'F1 B1 F2 B2 F3 B3 F4 B4']);
  });
  it('matches the hand-written sequences for four stages', () => {
    expect(ordersFor('1f1b', 4, 5).map(show)).toEqual([
      'F1 F2 F3 F4 B1 F5 B2 B3 B4 B5',
      'F1 F2 F3 B1 F4 B2 F5 B3 B4 B5',
      'F1 F2 B1 F3 B2 F4 B3 F5 B4 B5',
      'F1 B1 F2 B2 F3 B3 F4 B4 F5 B5',
    ]);
  });
  it('turns into forward-then-backward when there are fewer micro-batches than stages', () => {
    expect(show(ordersFor('1f1b', 4, 2)[0])).toBe('F1 F2 B1 B2');
  });
  it.each(grid)('follows Megatron for %i stages and %i micro-batches', (p, m) => {
    ordersFor('1f1b', p, m).forEach((order, s) =>
      expect(show(order)).toBe(megatronTrace(s, p, m).filter((e) => /^[FB]/.test(e)).join(' ')),
    );
  });
  it('sends and receives in the order expected for two stages and four micro-batches', () => {
    expect(megatronTrace(0, 2, 4).join(' ')).toBe(
      'F1 sendF1 F2 sendF2 recvB1 B1 F3 sendF3 recvB2 B2 F4 sendF4 recvB3 B3 recvB4 B4',
    );
    expect(megatronTrace(1, 2, 4).join(' ')).toBe(
      'recvF1 F1 B1 sendB1 recvF2 F2 B2 sendB2 recvF3 F3 B3 sendB3 recvF4 F4 B4 sendB4',
    );
  });
});

describe('timing', () => {
  it('gives the hand-computed timeline for two stages and four micro-batches', () => {
    const { jobs, makespan } = run('1f1b', ideal(2, 4));
    const line = (s: number) => jobs.filter((j) => j.stage === s).map((j) => `${j.kind}${j.mb + 1}@${j.start}`).join(' ');
    expect(line(0)).toBe('F1@0 F2@1 B1@3 F3@4 B2@5 F4@6 B3@7 B4@9');
    expect(line(1)).toBe('F1@1 B1@2 F2@3 B2@4 F3@5 B3@6 F4@7 B4@8');
    expect(makespan).toBe(10);
  });
  it('counts size / bandwidth and latency once per message', () => {
    const r = run('1f1b', { stages: 2, microBatches: 1, forward: 10, backward: 20, transfer: 4, latency: 1 });
    expect(r.transfers).toEqual([
      { link: 0, kind: 'F', mb: 0, ready: 10, start: 10, arrive: 15 },
      { link: 0, kind: 'B', mb: 0, ready: 45, start: 45, arrive: 50 },
    ]);
    expect(r.makespan).toBe(70);
  });
  it('queues messages that leave in the same direction', () => {
    const r = run('gpipe', { stages: 2, microBatches: 3, forward: 1, backward: 1, transfer: 5, latency: 0 });
    expect(r.transfers.filter((t) => t.kind === 'F').map((t) => [t.ready, t.start, t.arrive])).toEqual([[1, 1, 6], [2, 6, 11], [3, 11, 16]]);
  });
  it('converts bytes and Gb/s to milliseconds', () => {
    expect(transferMs(125e6, 1)).toBe(1000);
    expect(transferMs(2 ** 26, 100)).toBeCloseTo(5.369, 3);
    expect(transferMs(1, Infinity)).toBe(0);
  });
});

describe('ideal case: equal stages and free transfers', () => {
  it.each(grid)('GPipe and 1F1B finish together with idle share (p-1)/(m+p-1), p=%i m=%i', (p, m) => {
    for (const [forward, backward] of [[1, 1], [1, 2], [3, 1]]) {
      const cfg = { ...ideal(p, m), forward, backward };
      const g = run('gpipe', cfg);
      const o = run('1f1b', cfg);
      expect(g.makespan).toBe((m + p - 1) * (forward + backward));
      expect(o.makespan).toBe(g.makespan);
      expect(g.idle).toBeCloseTo(idealBubble(p, m), 12);
      expect(o.idle).toBeCloseTo(idealBubble(p, m), 12);
    }
  });
  it.each(grid)('serial keeps one GPU busy at a time, p=%i m=%i', (p, m) => {
    expect(run('serial', ideal(p, m)).makespan).toBe(2 * p * m);
  });
});

describe('activations held in memory', () => {
  it.each(grid)('peaks are exact per stage, p=%i m=%i', (p, m) => {
    const stages = Array.from({ length: p }, (_, s) => s);
    for (const transfer of [0, 0.5, 3]) {
      const cfg = { ...ideal(p, m), transfer };
      expect(run('serial', cfg).peakHeld).toEqual(stages.map(() => 1));
      expect(run('gpipe', cfg).peakHeld).toEqual(stages.map(() => m));
      expect(run('1f1b', cfg).peakHeld).toEqual(stages.map((s) => Math.min(m, p - s)));
    }
  });
  it('releases a micro-batch when its backward pass ends', () => {
    const { jobs } = run('1f1b', ideal(2, 4));
    expect(heldAt(jobs, 0, 1.5)).toEqual([0, 1]);
    expect(heldAt(jobs, 0, 4)).toEqual([1, 2]);
    expect(heldAt(jobs, 0, 10)).toEqual([]);
  });
});

describe('invariants for every schedule and network', () => {
  const cases = grid.flatMap(([p, m]) => names.map((n) => [n, p, m] as const));
  it.each(cases)('%s p=%i m=%i completes, respects dependencies and never overlaps', (name, p, m) => {
    for (const [transfer, latency] of [[0, 0], [0.3, 0.1], [2.5, 0], [1, 4]]) {
      const cfg = { stages: p, microBatches: m, forward: 1, backward: 1.7, transfer, latency };
      const r = run(name, cfg);
      expect(r.complete).toBe(true);
      expect(r.jobs).toHaveLength(2 * p * m);
      expect(r.transfers).toHaveLength(2 * (p - 1) * m);
      const job = (s: number, k: string, i: number) => r.jobs.find((j) => j.stage === s && j.kind === k && j.mb === i)!;
      const msg = (l: number, k: string, i: number) => r.transfers.find((t) => t.link === l && t.kind === k && t.mb === i)!;
      for (let s = 0; s < p; s++) {
        const own = r.jobs.filter((j) => j.stage === s);
        for (let i = 1; i < own.length; i++) expect(own[i].start).toBeGreaterThanOrEqual(own[i - 1].end);
        for (let i = 0; i < m; i++) {
          expect(job(s, 'B', i).start).toBeGreaterThanOrEqual(job(s, 'F', i).end);
          if (s > 0) {
            expect(msg(s - 1, 'F', i).start).toBeGreaterThanOrEqual(job(s - 1, 'F', i).end);
            expect(job(s, 'F', i).start).toBeGreaterThanOrEqual(msg(s - 1, 'F', i).arrive);
          }
          if (s < p - 1) {
            expect(msg(s, 'B', i).start).toBeGreaterThanOrEqual(job(s + 1, 'B', i).end);
            expect(job(s, 'B', i).start).toBeGreaterThanOrEqual(msg(s, 'B', i).arrive);
          }
        }
      }
      expect(run(name, cfg)).toEqual(r);
    }
  });
  it('reports orders that block each other instead of hanging', () => {
    const a: Order = [{ kind: 'F', mb: 0 }, { kind: 'B', mb: 0 }, { kind: 'F', mb: 1 }, { kind: 'B', mb: 1 }];
    const b: Order = [{ kind: 'F', mb: 0 }, { kind: 'F', mb: 1 }, { kind: 'B', mb: 0 }, { kind: 'B', mb: 1 }];
    expect(simulate(ideal(2, 2), [a, b]).complete).toBe(false);
  });
});
