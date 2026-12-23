/**
 * A small, exact and deterministic model of pipeline-parallel training.
 *
 * What it models
 *  - `stages` GPUs, each holding a consecutive part of the network.
 *  - `microBatches` micro-batches, each needing one forward and one backward pass per stage.
 *  - One job at a time per stage.
 *  - One link between neighbours, full duplex. Each direction carries one message at a time;
 *    a message occupies the link for size / bandwidth and arrives one latency later.
 *  - Transfers overlap with compute: a GPU does not wait for its own sends.
 *
 * What it leaves out: packets, congestion control, other traffic, tensor and data parallelism,
 * memory transfers, and the optimiser step. It is a teaching model, not a simulator.
 *
 * Stages and micro-batches are 0-based here and 1-based on screen.
 */

export type Kind = 'F' | 'B';
export interface Job {
  kind: Kind;
  mb: number;
}
/** The order in which one stage runs its jobs. */
export type Order = Job[];

export type ScheduleName = 'serial' | 'gpipe' | '1f1b';

export interface Config {
  stages: number;
  microBatches: number;
  /** Duration of one forward pass on one stage. */
  forward: number;
  /** Duration of one backward pass on one stage. */
  backward: number;
  /** Time one message occupies the link: size / bandwidth. */
  transfer: number;
  /** Delay between the last byte sent and the last byte received. */
  latency: number;
}

export interface PlacedJob extends Job {
  stage: number;
  start: number;
  end: number;
  /** When this stage became free, i.e. when it could have started at the earliest. */
  free: number;
}

export interface Transfer {
  /** Link i joins stage i and stage i + 1. */
  link: number;
  /** F carries activations to the next stage, B carries gradients to the previous one. */
  kind: Kind;
  mb: number;
  /** When the message was ready to leave. */
  ready: number;
  start: number;
  arrive: number;
}

export interface Simulation {
  config: Config;
  jobs: PlacedJob[];
  transfers: Transfer[];
  makespan: number;
  /** Share of all GPU time spent waiting, between 0 and 1. */
  idle: number;
  /** Per stage: most micro-batches whose activations are held at once. */
  peakHeld: number[];
  /** False when the given orders block each other; `jobs` then stops where they block. */
  complete: boolean;
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const F = (mb: number): Job => ({ kind: 'F', mb });
const B = (mb: number): Job => ({ kind: 'B', mb });

/** Finish each micro-batch completely before starting the next. */
export const serialOrder = (m: number): Order => range(m).flatMap((i) => [F(i), B(i)]);

/** GPipe style: every forward pass, then every backward pass. */
export const gpipeOrder = (m: number): Order => [...range(m).map(F), ...range(m).map(B)];

/**
 * 1F1B, following `forward_backward_pipelining_without_interleaving` in Megatron-LM
 * (megatron/core/pipeline_parallel/schedules.py).
 */
export function oneForwardOneBackwardOrder(stage: number, stages: number, m: number): Order {
  const warmup = Math.min(stages - stage - 1, m);
  const steady = m - warmup;
  return [
    ...range(warmup).map(F),
    ...range(steady).flatMap((i) => [F(i + warmup), B(i)]),
    ...range(warmup).map((i) => B(i + steady)),
  ];
}

export function ordersFor(name: ScheduleName, stages: number, m: number): Order[] {
  return range(stages).map((s) =>
    name === 'serial' ? serialOrder(m) : name === 'gpipe' ? gpipeOrder(m) : oneForwardOneBackwardOrder(s, stages, m),
  );
}

/** Runs every stage as early as its order, its inputs and its links allow. */
export function simulate(config: Config, orders: Order[]): Simulation {
  const { stages, transfer, latency } = config;
  const jobs: PlacedJob[] = [];
  const transfers: Transfer[] = [];
  const next = range(stages).map(() => 0);
  const free = range(stages).map(() => 0);
  const linkFree = { F: range(stages).map(() => 0), B: range(stages).map(() => 0) };
  /** Arrival time of the message a job needs, keyed by receiving stage. */
  const inbox = new Map<string, number>();
  const forwardDone = new Set<string>();
  const key = (stage: number, kind: Kind, mb: number) => `${stage}${kind}${mb}`;

  // Each link direction has one sender, so stages can be advanced one after the other in any
  // sequence and still give the same times. Stop when a full pass moves nothing.
  for (let moved = true; moved; ) {
    moved = false;
    for (let s = 0; s < stages; s++) {
      for (;;) {
        const job = orders[s]?.[next[s]];
        if (!job) break;
        const { kind, mb } = job;
        if (kind === 'B' && !forwardDone.has(key(s, 'F', mb))) break;
        const needsMessage = kind === 'F' ? s > 0 : s < stages - 1;
        const arrival = needsMessage ? inbox.get(key(s, kind, mb)) : 0;
        if (arrival === undefined) break;

        const start = Math.max(free[s], arrival);
        const end = start + (kind === 'F' ? config.forward : config.backward);
        jobs.push({ stage: s, kind, mb, start, end, free: free[s] });
        free[s] = end;
        next[s]++;
        moved = true;
        if (kind === 'F') forwardDone.add(key(s, 'F', mb));

        const to = kind === 'F' ? s + 1 : s - 1;
        if (to >= 0 && to < stages) {
          const link = Math.min(s, to);
          const depart = Math.max(end, linkFree[kind][link]);
          linkFree[kind][link] = depart + transfer;
          const arrive = depart + transfer + latency;
          transfers.push({ link, kind, mb, ready: end, start: depart, arrive });
          inbox.set(key(to, kind, mb), arrive);
        }
      }
    }
  }

  jobs.sort((a, b) => a.start - b.start || a.stage - b.stage);
  transfers.sort((a, b) => a.start - b.start || a.link - b.link);
  const makespan = Math.max(0, ...free);
  const busy = jobs.reduce((sum, j) => sum + j.end - j.start, 0);
  return {
    config,
    jobs,
    transfers,
    makespan,
    idle: makespan === 0 ? 0 : 1 - busy / (stages * makespan),
    peakHeld: range(stages).map((s) => peakHeld(jobs, s)),
    complete: next.every((n, s) => n === (orders[s]?.length ?? 0)),
  };
}

export const run = (name: ScheduleName, config: Config) =>
  simulate(config, ordersFor(name, config.stages, config.microBatches));

/**
 * Micro-batches whose activations a stage holds at time t: the forward pass has started and the
 * backward pass has not finished. Megatron keeps input and output tensors over the same span.
 */
export function heldAt(jobs: PlacedJob[], stage: number, t: number): number[] {
  const held = new Set<number>();
  for (const j of jobs) {
    if (j.stage !== stage) continue;
    if (j.kind === 'F' && j.start <= t) held.add(j.mb);
  }
  for (const j of jobs) if (j.stage === stage && j.kind === 'B' && j.end <= t) held.delete(j.mb);
  return [...held].sort((a, b) => a - b);
}

function peakHeld(jobs: PlacedJob[], stage: number): number {
  // The count only rises when a forward pass starts.
  return Math.max(
    0,
    ...jobs.filter((j) => j.stage === stage && j.kind === 'F').map((j) => heldAt(jobs, stage, j.start).length),
  );
}

/** Idle share of the ideal pipeline: equal stages, free transfers. */
export const idealBubble = (stages: number, m: number) => (stages - 1) / (m + stages - 1);

/** Time a message occupies the link, in milliseconds. */
export const transferMs = (bytes: number, gbps: number) => (gbps === Infinity ? 0 : (bytes * 8) / (gbps * 1e6));
