import { reducedMotion } from './dom';

/** With reduced motion, a run is shown as this many still pictures. */
const STILLS = 12;

/** A playhead that moves through model time. */
export class Player {
  t = 0;
  end = 0;
  playing = false;
  private last = 0;
  private frame = 0;
  private still = -1;

  /** `seconds` is how long the whole schedule takes on screen. */
  constructor(
    private seconds: () => number,
    private onChange: (t: number, playing: boolean) => void,
  ) {}

  load(end: number) {
    this.pause();
    this.end = end;
    this.seek(0);
  }
  play() {
    if (this.playing) return;
    if (this.t >= this.end) this.t = 0;
    this.playing = true;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
    this.onChange(this.t, true);
  }
  pause() {
    cancelAnimationFrame(this.frame);
    if (!this.playing) return;
    this.playing = false;
    this.onChange(this.t, false);
  }
  toggle() {
    this.playing ? this.pause() : this.play();
  }
  seek(t: number) {
    this.t = Math.max(0, Math.min(this.end, t));
    this.onChange(this.t, this.playing);
  }
  private tick = (now: number) => {
    // A hidden tab stops the frames; do not jump when it comes back.
    const dt = Math.max(0, Math.min(now - this.last, 100)) / 1000;
    this.last = now;
    this.t = Math.min(this.end, this.t + (dt * this.end) / this.seconds());
    if (this.t >= this.end) this.playing = false;
    else this.frame = requestAnimationFrame(this.tick);
    if (reducedMotion() && this.playing) {
      const still = Math.floor((this.t / this.end) * STILLS);
      if (still === this.still) return;
      this.still = still;
    }
    this.onChange(this.t, this.playing);
  };
}
