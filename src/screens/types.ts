import type { City } from '../city/city';

export interface Ctx {
  city: City;
  /** Area for the timeline, under the city. */
  chart: HTMLElement;
  panel: HTMLElement;
  presenting: () => boolean;
  next: () => void;
}

export interface Screen {
  /** Space bar in presenter mode: play, pause or advance. */
  space?: () => void;
  key?: (key: string) => boolean;
  destroy?: () => void;
}
