import { type Config, type Kind, type Order, type Simulation, run, simulate } from './pipeline';

/** The round: two GPUs, four micro-batches, every job one step long, free transfers. */
export const ROUND: Config = { stages: 2, microBatches: 4, forward: 1, backward: 1, transfer: 0, latency: 0 };

export interface Move {
  stage: number;
  kind: Kind;
}

export const ordersFromMoves = (moves: Move[], cfg: Config = ROUND): Order[] => {
  const orders: Order[] = Array.from({ length: cfg.stages }, () => []);
  for (const { stage, kind } of moves)
    orders[stage].push({ kind, mb: orders[stage].filter((j) => j.kind === kind).length });
  return orders;
};

export const nextMb = (moves: Move[], stage: number, kind: Kind) =>
  moves.filter((m) => m.stage === stage && m.kind === kind).length;

export const isDone = (moves: Move[], cfg: Config = ROUND) => moves.length === cfg.stages * cfg.microBatches * 2;

/** Why a move is not possible yet, in one sentence, or null when it is allowed. */
export function whyNot(moves: Move[], { stage, kind }: Move, cfg: Config = ROUND): string | null {
  const mb = nextMb(moves, stage, kind);
  const me = `GPU ${stage + 1}`;
  const n = mb + 1;
  if (mb >= cfg.microBatches) return `${me} has already run all ${cfg.microBatches} ${kind === 'F' ? 'forward' : 'backward'} passes.`;
  if (kind === 'F') {
    if (stage > 0 && nextMb(moves, stage - 1, 'F') <= mb)
      return `${me} has no input yet. GPU ${stage} must run forward ${n} and send its activations first.`;
    return null;
  }
  if (nextMb(moves, stage, 'F') <= mb) return `Backward ${n} needs the activations of forward ${n}, which ${me} has not run yet.`;
  if (stage < cfg.stages - 1 && nextMb(moves, stage + 1, 'B') <= mb)
    return `${me} is missing the gradients of micro-batch ${n}. GPU ${stage + 2} must run backward ${n} first.`;
  return null;
}

export const simulateMoves = (moves: Move[], cfg: Config = ROUND): Simulation => simulate(cfg, ordersFromMoves(moves, cfg));

/** GPU steps without work, from the start to the last job: the hatched area of the timeline. */
export const idleSteps = (s: Simulation) => Math.round(s.idle * s.makespan * s.config.stages);

export type Verdict = 'same' | 'more-memory' | 'slower-less-memory' | 'slower' | 'slower-more-memory';

export interface Comparison {
  verdict: Verdict;
  title: string;
  text: string;
  mine: Simulation;
  reference: Simulation;
}

const steps = (n: number) => `${n} step${n === 1 ? '' : 's'}`;

/** Compares a finished round with 1F1B. Memory is judged on the GPU that holds the most. */
export function compare(moves: Move[], cfg: Config = ROUND): Comparison {
  const mine = simulateMoves(moves, cfg);
  const reference = run('1f1b', cfg);
  const extra = mine.makespan - reference.makespan;
  const peak = Math.max(...mine.peakHeld);
  const refPeak = Math.max(...reference.peakHeld);
  const total = (s: Simulation) => s.peakHeld.reduce((a, b) => a + b, 0);

  const result = (verdict: Verdict, title: string, text: string) => ({ verdict, title, text, mine, reference });

  if (extra === 0 && peak === refPeak && total(mine) === total(reference))
    return result(
      'same',
      'You matched 1F1B.',
      `Finished in ${steps(mine.makespan)}, never holding more than ${peak} micro-batches on a GPU. No other order in this round is as fast with less memory.`,
    );
  if (extra === 0)
    return result(
      'more-memory',
      'Just as fast, but heavier.',
      peak > refPeak
        ? `You also took ${steps(mine.makespan)}, but one GPU held ${peak} micro-batches at once. 1F1B needs only ${refPeak}. Same time, less memory: that is what 1F1B is for.`
        : `You also took ${steps(mine.makespan)}, but GPU 2 held ${mine.peakHeld[1]} micro-batches at once. With 1F1B it holds ${reference.peakHeld[1]}. Same time, less memory: that is what 1F1B is for.`,
    );
  if (peak < refPeak)
    return result(
      'slower-less-memory',
      'Light on memory, but slow.',
      `You held only ${peak} micro-batch at a time, but took ${steps(extra)} longer because one GPU was often waiting. 1F1B holds ${refPeak} and keeps both busier.`,
    );
  if (peak === refPeak)
    return result(
      'slower',
      `${steps(extra)} behind 1F1B.`,
      `${total(mine) === total(reference) ? 'You used the same memory' : `GPU 2 held ${mine.peakHeld[1]} micro-batches at once instead of ${reference.peakHeld[1]}`}, ${total(mine) === total(reference) ? 'but' : 'and you'} left GPUs waiting longer. 1F1B takes ${steps(reference.makespan)}, you took ${mine.makespan}.`,
    );
  return result(
    'slower-more-memory',
    `${steps(extra)} behind 1F1B.`,
    `One GPU held ${peak} micro-batches at once and there was more waiting. 1F1B holds at most ${refPeak} and takes ${steps(reference.makespan)}.`,
  );
}
