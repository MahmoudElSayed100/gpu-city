import { type Config, type ScheduleName, type Simulation, run, transferMs } from './pipeline';

/**
 * Example values for "Change the training". They are round numbers chosen to be readable, not
 * measurements: one message is 2 sequences x 2,048 tokens x 8,192 hidden values x 2 bytes.
 */
export const MESSAGE = { sequences: 2, tokens: 2048, hidden: 8192, bytesPerValue: 2 };
export const MESSAGE_BYTES = MESSAGE.sequences * MESSAGE.tokens * MESSAGE.hidden * MESSAGE.bytesPerValue;
export const PASS_MS = 10;
export const LATENCY_MS = 0.005;
export const SPEEDS = [25, 50, 100, 200, 400, Infinity];

export const trainingConfig = (stages: number, microBatches: number, gbps: number): Config => ({
  stages,
  microBatches,
  forward: PASS_MS,
  backward: PASS_MS,
  transfer: transferMs(MESSAGE_BYTES, gbps),
  latency: gbps === Infinity ? 0 : LATENCY_MS,
});

export const maxHeld = (s: Simulation) => Math.max(...s.peakHeld);

/** What changes between "all forward first" and 1F1B for this configuration, in plain words. */
export function insight(cfg: Config, name: ScheduleName = '1f1b'): string {
  const g = run('gpipe', cfg);
  const o = run('1f1b', cfg);
  const diff = o.makespan - g.makespan;
  const [hg, ho] = [maxHeld(g), maxHeld(o)];
  if (cfg.microBatches === 1) return 'With a single micro-batch there is nothing to overlap, so every schedule gives the same timeline.';
  if (name === 'serial')
    return `One at a time holds a single micro-batch, but only one GPU works at any moment. It takes ${Math.round(run('serial', cfg).makespan)} ms, 1F1B takes ${Math.round(o.makespan)} ms.`;
  const memory = hg === ho
    ? `1F1B and all-forward-first both hold up to ${ho} micro-batches, because there are no more micro-batches than GPUs.`
    : `1F1B holds at most ${ho} micro-batches on a GPU, all-forward-first holds ${hg}.`;
  if (Math.abs(diff) < 0.05) return `${memory} Here both take the same time.`;
  // From the rounded totals, so that it matches the numbers on screen.
  const ms = Math.abs(Math.round(o.makespan) - Math.round(g.makespan)) || 'less than 1';
  if (diff > 0)
    return `${memory} Here 1F1B takes ${ms} ms longer: ${hg === ho ? 'the later GPUs hold fewer micro-batches' : 'with fewer micro-batches in flight'}, ${hg === ho ? 'so they' : 'GPUs'} wait more often for the network.`;
  return `${memory} Here 1F1B is also ${ms} ms faster, because activations and gradients use both directions of the road at once.`;
}
