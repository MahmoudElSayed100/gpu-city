import { cityAt, emptyCity } from '../city/state';
import { run } from '../engine/pipeline';
import { trainingConfig } from '../engine/training';
import qr from '../assets/qr.svg?url';
import { el } from '../ui/dom';
import { Player } from '../ui/player';
import type { Ctx, Screen } from './types';

const INTRO =
  'A large AI model can be split over several GPUs. Each building is a GPU, and the road is the network between them.';
const STORY: [number, string][] = [
  [0, 'Blue trucks carry activations to the next GPU.'],
  [0.4, 'Orange cars carry gradients back.'],
  [0.72, 'A dark building is a GPU that waits for the network.'],
];

export function opening(ctx: Ctx): Screen {
  const sim = run('1f1b', trainingConfig(2, 3, 50));
  const lead = el('p', { class: 'lead', 'aria-live': 'polite' }, INTRO);
  const say = (text: string) => {
    if (lead.textContent !== text) lead.textContent = text;
  };
  const button = el('button', { class: 'btn big', id: 'run', onclick: () => player.toggle() }, 'Run the city');
  const after = el('div', { class: 'reveal', hidden: true },
    el('p', { class: 'message' },
      'Open-source SimAI estimates this traffic with a formula. This project makes it travel through the simulated network.'),
    el('div', { class: 'row' },
      el('button', { class: 'btn big', id: 'to-game', onclick: ctx.next }, 'Now you run it'),
      el('button', { class: 'btn ghost', onclick: () => { lead.hidden = false; player.play(); } }, 'Play again')),
  );
  const player = new Player(() => 9, (t, playing) => {
    ctx.city.show(cityAt(sim, t));
    const share = t / sim.makespan;
    say(playing ? [...STORY].reverse().find(([from]) => share >= from)![1] : INTRO);
    button.textContent = playing ? 'Pause' : t > 0 && t < sim.makespan ? 'Continue' : 'Run the city';
    if (t >= sim.makespan) {
      lead.hidden = true;
      button.hidden = true;
      after.hidden = false;
    }
  });
  player.end = sim.makespan;
  ctx.city.show(emptyCity(2));
  ctx.panel.append(
    el('h1', {}, 'GPU City'),
    lead,
    button,
    after,
    el('figure', { class: 'scan' },
      el('img', { src: qr, alt: 'QR code for elsayed.engineer/gpu-city', width: 260, height: 260 }),
      el('figcaption', {}, 'Scan to try it on your phone')),
  );
  return { space: () => player.toggle(), destroy: () => player.pause() };
}
