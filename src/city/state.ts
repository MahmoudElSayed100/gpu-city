import { type Kind, type Simulation, heldAt } from '../engine/pipeline';

/** Everything the city needs to draw one moment. It knows nothing about schedules. */
export interface TowerState {
  job: { kind: Kind; mb: number; progress: number } | null;
  held: number[];
}
export interface VehicleState {
  link: number;
  kind: Kind;
  mb: number;
  /** 0 at the sender, 1 at the receiver. */
  progress: number;
  /** Position in the queue when the road is still busy, 0 when driving. */
  queue: number;
}
export interface CityState {
  towers: TowerState[];
  vehicles: VehicleState[];
  /** Vehicle or tower to point out. */
  focus?: { stage?: number; link?: number; kind: Kind; mb: number };
}

export const emptyCity = (stages: number): CityState => ({
  towers: Array.from({ length: stages }, () => ({ job: null, held: [] })),
  vehicles: [],
});

export function cityAt(sim: Simulation, t: number): CityState {
  const towers = Array.from({ length: sim.config.stages }, (_, s): TowerState => {
    const j = sim.jobs.find((x) => x.stage === s && x.start <= t && t < x.end);
    return {
      job: j ? { kind: j.kind, mb: j.mb, progress: (t - j.start) / (j.end - j.start) } : null,
      held: heldAt(sim.jobs, s, t),
    };
  });
  const queues = new Map<string, number>();
  const vehicles: VehicleState[] = [];
  for (const v of sim.transfers) {
    if (t < v.ready || t >= v.arrive) continue;
    const lane = `${v.link}${v.kind}`;
    if (t < v.start) {
      const queue = (queues.get(lane) ?? 0) + 1;
      queues.set(lane, queue);
      vehicles.push({ link: v.link, kind: v.kind, mb: v.mb, progress: 0, queue });
    } else {
      vehicles.push({ link: v.link, kind: v.kind, mb: v.mb, progress: (t - v.start) / (v.arrive - v.start), queue: 0 });
    }
  }
  return { towers, vehicles };
}
