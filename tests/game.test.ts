import { describe, expect, it } from 'vitest';
import { type Move, ROUND, compare, idleSteps, isDone, simulateMoves, whyNot } from '../src/engine/game';
import { ordersFor } from '../src/engine/pipeline';

const options: Move[] = [0, 1].flatMap((stage) => [{ stage, kind: 'F' as const }, { stage, kind: 'B' as const }]);

/** Every distinct finished round, as the pair of job orders. */
function allRounds(): Map<string, Move[]> {
  const done = new Map<string, Move[]>();
  const seen = new Set<string>();
  const id = (m: Move[]) => [0, 1].map((s) => m.filter((x) => x.stage === s).map((x) => x.kind).join('')).join('|');
  const walk = (moves: Move[]) => {
    const k = id(moves);
    if (seen.has(k)) return;
    seen.add(k);
    if (isDone(moves)) return void done.set(k, moves);
    const legal = options.filter((o) => whyNot(moves, o) === null);
    expect(legal.length).toBeGreaterThan(0); // the player can never get stuck
    legal.forEach((o) => walk([...moves, o]));
  };
  walk([]);
  return done;
}
const rounds = allRounds();
const play = (s: string): Move[] => s.split(' ').map((x) => ({ stage: +x[1] - 1, kind: x[0] as 'F' | 'B' }));

describe('the round', () => {
  it('offers only rounds that finish, and never gets stuck', () => {
    expect(rounds.size).toBeGreaterThan(50);
    for (const m of rounds.values()) expect(simulateMoves(m).complete).toBe(true);
  });
  it('contains 1F1B, and no round is as fast with less memory, or faster at all', () => {
    const key = ordersFor('1f1b', 2, 4).map((o) => o.map((j) => j.kind).join('')).join('|');
    const reference = compare(rounds.get(key)!);
    expect(reference.verdict).toBe('same');
    expect(reference.mine.makespan).toBe(10);
    for (const m of rounds.values()) {
      const r = simulateMoves(m);
      expect(r.makespan).toBeGreaterThanOrEqual(10);
      if (r.makespan === 10) {
        expect(r.peakHeld[0]).toBeGreaterThanOrEqual(2);
        expect(r.peakHeld[1]).toBeGreaterThanOrEqual(1);
      }
    }
  });
  it('judges every possible round truthfully', () => {
    for (const m of rounds.values()) {
      const c = compare(m);
      const peak = Math.max(...c.mine.peakHeld);
      if (c.verdict === 'same') expect([c.mine.makespan, c.mine.peakHeld]).toEqual([10, [2, 1]]);
      if (c.verdict === 'more-memory') expect(c.mine.makespan === 10 && c.mine.peakHeld[0] + c.mine.peakHeld[1] > 3).toBe(true);
      if (c.verdict.startsWith('slower')) expect(c.mine.makespan).toBeGreaterThan(10);
      if (c.verdict === 'slower-less-memory') expect(peak).toBe(1);
      if (c.verdict === 'slower') expect(peak).toBe(2);
      if (c.verdict === 'slower-more-memory') expect(peak).toBeGreaterThan(2);
    }
  });
  it('says who held more, and never that 1F1B leaves no GPU waiting', () => {
    for (const m of rounds.values()) {
      const c = compare(m);
      const more = c.mine.peakHeld.map((n, s) => n > c.reference.peakHeld[s]);
      if (/same memory/.test(c.text)) expect(c.mine.peakHeld).toEqual(c.reference.peakHeld);
      if (/GPU 2 held/.test(c.text)) expect(more[1]).toBe(true);
      expect(c.text).not.toMatch(/keeps both busy\b/);
    }
    expect(compare(play('F1 F1 F2 F2 B2 B1 B2 F1 F2 B1 B2 F1 F2 B1 B2 B1')).text).toMatch(/^GPU 2 held 2 micro-batches at once instead of 1/);
  });
  it('counts waiting the same way everywhere: the whole hatched area', () => {
    for (const m of rounds.values()) {
      const s = simulateMoves(m);
      expect(idleSteps(s)).toBe(2 * s.makespan - 16);
    }
    expect(idleSteps(compare(rounds.values().next().value!).reference)).toBe(4);
  });
  it('explains illegal moves', () => {
    expect(whyNot([], { stage: 1, kind: 'F' })).toMatch(/GPU 1 must run forward 1/);
    expect(whyNot([], { stage: 0, kind: 'B' })).toMatch(/needs the activations of forward 1/);
    expect(whyNot(play('F1'), { stage: 0, kind: 'B' })).toMatch(/GPU 2 must run backward 1/);
    expect(whyNot(play('F1 F1 F1 F1'), { stage: 0, kind: 'F' })).toMatch(/already run all 4/);
    expect(ROUND.stages).toBe(2);
  });
});
