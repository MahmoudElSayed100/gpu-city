import { cityAt, emptyCity } from '../city/state';
import { run } from '../engine/pipeline';
import { trainingConfig } from '../engine/training';
import qr from '../assets/qr.svg?url';
import data from '../data/project.json';
import { el } from '../ui/dom';
import { Player } from '../ui/player';
import type { Ctx, Screen } from './types';

const INTRO = 'A large AI model can be split over several GPUs. Each building is a GPU, and the road is the network between them.';
const STORY: [number, string][] = [
  [0, 'Blue trucks carry activations to the next GPU.'],
  [0.4, 'Orange cars carry gradients back.'],
  [0.72, 'A dark building is a GPU with nothing to do yet: it waits for the other GPU.'],
];
const MESSAGE = 'Open-source SimAI estimates this traffic with a formula. This project will make it travel through the simulated network.';

export function opening(ctx: Ctx, openTerminal: () => void): Screen {
  const sim = run('1f1b', trainingConfig(2, 3, 50));
  const lead = el('p', { class: 'story', 'aria-live': 'polite' }, INTRO);
  const say = (text: string) => {
    if (lead.textContent !== text) lead.textContent = text;
  };
  const button = el('button', { class: 'k-btn primary', id: 'run', onclick: () => player.toggle() }, 'Run the city');
  const onward = el('button', { class: 'k-btn primary', id: 'to-game', hidden: true, onclick: ctx.next }, 'Now you run it ↓');
  const again = el('button', { class: 'k-btn ghost', hidden: true, onclick: () => player.play() }, 'Play again');

  const player = new Player(() => 9, (t, playing) => {
    ctx.city.show(cityAt(sim, t));
    const share = t / sim.makespan;
    const over = share >= 1;
    say(over ? MESSAGE : playing || t > 0 ? [...STORY].reverse().find(([from]) => share >= from)![1] : INTRO);
    lead.classList.toggle('message', over);
    button.textContent = playing ? 'Pause' : t > 0 ? 'Continue' : 'Run the city';
    button.hidden = over;
    onward.hidden = again.hidden = !over;
  });
  player.end = sim.makespan;
  ctx.city.show(emptyCity(2));
  ctx.panel.append(
    lead,
    el('div', { class: 'k-cta' },
      button, onward, again,
      el('a', { class: 'k-btn ghost wide-only', href: data.source }, 'Read the code'),
      el('button', { class: 'k-btn ghost wide-only', onclick: openTerminal },
        el('span', { class: 'k-mouse' }, 'press ', el('kbd', { class: 'k-key' }, 'T')), ' open terminal')),
    el('figure', { class: 'scan' },
      el('img', { src: qr, alt: 'QR code for elsayed.engineer/gpu-city', width: 260, height: 260 }),
      el('figcaption', {}, 'Scan to try it on your phone')),
  );
  return {
    space: () => player.toggle(),
    visible: (yes) => yes || player.pause(),
    destroy: () => player.pause(),
  };
}
