import { describe, expect, it } from 'vitest';
import { run } from '../src/engine/pipeline';
import { SPEEDS, insight, maxHeld, trainingConfig } from '../src/engine/training';

const settings = [2, 3, 4].flatMap((p) => [1, 2, 3, 4, 5, 6, 7, 8].flatMap((m) => SPEEDS.map((v) => trainingConfig(p, m, v))));

describe('the sentence under the timeline, for every setting', () => {
  it('gives the difference between the totals on screen', () => {
    for (const cfg of settings) {
      const ms = /(\d+) ms (longer|faster)/.exec(insight(cfg));
      if (!ms || insight(cfg).includes('less than')) continue;
      const shown = Math.round(run('1f1b', cfg).makespan) - Math.round(run('gpipe', cfg).makespan);
      expect(ms[2] === 'longer' ? shown : -shown).toBe(+ms[1]);
    }
    expect(insight(trainingConfig(2, 4, 100))).toContain('10 ms longer');
  });
  it('does not say that both hold the same and then that 1F1B holds fewer', () => {
    let later = 0;
    for (const cfg of settings) {
      const text = insight(cfg);
      const [g, o] = [run('gpipe', cfg), run('1f1b', cfg)];
      if (text.includes('fewer micro-batches in flight')) expect(maxHeld(o)).toBeLessThan(maxHeld(g));
      if (text.includes('later GPUs hold fewer')) {
        later++;
        expect(o.peakHeld.at(-1)).toBeLessThan(g.peakHeld.at(-1)!);
      }
    }
    expect(later).toBeGreaterThan(0);
  });
  it('talks about one at a time when that is selected', () => {
    const cfg = trainingConfig(2, 4, 100);
    expect(insight(cfg, 'serial')).toContain(`It takes ${Math.round(run('serial', cfg).makespan)} ms`);
    for (const c of settings) {
      const jobs = run('serial', c).jobs; // sorted by start
      jobs.slice(1).forEach((j, i) => expect(j.start).toBeGreaterThanOrEqual(jobs[i].end - 1e-9));
    }
  });
});
