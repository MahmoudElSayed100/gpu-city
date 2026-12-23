import type { City } from '../city/city';

/** What a screen gets to draw on. Text-only screens have no city and no chart. */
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
  /** Called when the section scrolls into or out of view. */
  visible?: (yes: boolean) => void;
  destroy?: () => void;
}
