import './kit/kit.css';
import './styles.css';
import qr from './assets/qr.svg?url';
import { City } from './city/city';
import data from './data/project.json';
import { mount as mountKit } from './kit/kit.js';
import Lenis from './kit/vendor/lenis.mjs';
import { formula } from './screens/formula';
import { opening } from './screens/opening';
import { project } from './screens/project';
import { scheduler } from './screens/scheduler';
import { training } from './screens/training';
import type { Ctx, Screen } from './screens/types';
import { el, svg } from './ui/dom';

// WebKit can run this file before the stylesheet has arrived. A link to a section would then scroll to the wrong place,
// and the timeline would read the wrong text size.
const sheet = document.querySelector<HTMLLinkElement>('link[rel="stylesheet"]');
if (sheet && !sheet.sheet)
  await new Promise((done) => ['load', 'error'].forEach((e) => sheet.addEventListener(e, done)));

interface Part {
  id: string;
  name: string;
  root: HTMLElement;
  /** Where "next" scrolls to: the board itself on a section that has one. */
  target: HTMLElement;
  city?: City;
  stage?: HTMLElement;
  chart?: HTMLElement;
  panel: HTMLElement;
  make: (ctx: Ctx) => Screen;
  screen: Screen;
}

const body = document.body;
const presenting = () => body.classList.contains('presenting');
const parts: Part[] = [];
let active = 0;

// ---- page ---------------------------------------------------------------------------------------------------------

function hero(): Part {
  const canvas = el('canvas', { 'aria-hidden': 'true' });
  const panel = el('div', { class: 'k-sub' });
  const title = document.createElement('k-title');
  title.innerHTML = 'GPU <b>City</b>';
  const tag = document.createElement('k-glitch');
  tag.textContent = '// PIPELINE PARALLELISM';
  const typed = document.createElement('k-typed');
  typed.setAttribute('lines', '> two buildings, one road|> blue goes out, orange comes back|> dark windows cost money');
  const stage = el('div', { class: 'stage' }, canvas, el('span', { class: 'model' }, 'simplified model'));
  const root = el('header', { class: 'k-hero', id: 'city' },
    el('div', { class: 'words' }, el('p', { class: 'k-pre' }, tag), el('h1', {}, title), typed, panel),
    stage,
    el('div', { class: 'k-meta wide-only' },
      el('div', {}, el('span', { class: 'k-wheel', 'aria-hidden': 'true' }), ' scroll to run it yourself')));
  return { id: 'city', name: 'The city', root, target: root, stage, city: new City(canvas), panel, make: (ctx) => opening(ctx, () => kit.openTerminal()), screen: {} };
}

function section(n: number, id: string, name: string, dim: string, icon: string, make: Part['make'], board: boolean): Part {
  const decode = (text: string) => {
    const d = document.createElement('k-decode');
    d.textContent = text;
    return d;
  };
  const panel = el('div', { class: 'panel' });
  const head = [
    el('div', { class: 'k-node' }, svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: icon })) as unknown as Node),
    el('p', { class: 'k-tag' }, decode(`0${n} / ${id.toUpperCase()}`)),
    el('h2', {}, decode(name), ' ', el('span', { class: 'dim' }, decode(dim))),
  ];
  const part: Part = { id, name, panel, make, screen: {}, root: el('section', { class: 'k-stage', id }, ...head), target: panel };
  if (!board) {
    part.root.append(panel);
    part.target = part.root;
    return part;
  }
  const canvas = el('canvas', { 'aria-hidden': 'true' });
  part.city = new City(canvas);
  part.stage = el('div', { class: 'stage' }, canvas);
  part.chart = el('div', { class: 'chart' });
  part.target = el('div', { class: 'k-window board' },
    el('header', {}, el('span', { class: 'path' }, `~/gpu-city/${id}`), el('span', { class: 'model' }, 'simplified model')),
    part.stage, part.chart, panel);
  part.root.append(part.target);
  return part;
}

parts.push(
  hero(),
  section(1, 'schedule', 'Be the scheduler,', 'keep both GPUs busy', 'M4 6h9M4 12h14M4 18h6M17 4l3 2-3 2', scheduler, true),
  section(2, 'training', 'Change the training,', 'watch who waits', 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', training, true),
  section(3, 'formula', 'Formula', 'or reality?', 'M4 19 19 4M6 6h4M8 4v4M14 17h5', formula, false),
  section(4, 'project', 'The project', 'and what comes next', 'M5 21V4M5 5h12l-3 4 3 4H5', project, false),
);

function start(part: Part) {
  part.screen.destroy?.();
  part.panel.replaceChildren();
  part.chart?.replaceChildren();
  part.screen = part.make({
    city: part.city!, chart: part.chart!, panel: part.panel, presenting,
    next: () => go(parts.indexOf(part) + 1),
  });
}

// ---- presenter mode -----------------------------------------------------------------------------------------------

const steps = el('nav', { class: 'steps', 'aria-label': 'Steps' },
  el('span', { class: 'k-pre' }, 'mahmoud@ai:', el('b', {}, '~/gpu-city'), '$'),
  ...parts.map((p, i) => el('a', { href: `#${p.id}`, onclick: (e: Event) => { e.preventDefault(); go(i); } }, el('b', {}, String(i + 1)), ' ', p.name.replace(',', ''))));
const keys = el('div', { class: 'keys', 'aria-hidden': 'true' },
  ...[['← →', 'step'], ['1–5', 'jump'], ['Space', 'play'], ['R', 'reset'], ['Q', 'QR code'], ['D', 'light or dark'], ['F', 'full screen'], ['Esc', 'leave']]
    .map(([k, t]) => el('span', {}, el('kbd', {}, k), ' ', t)));
const overlay = el('dialog', { class: 'qr', 'aria-label': 'QR code', onclick: () => overlay.close() },
  el('img', { src: qr, alt: 'QR code for elsayed.engineer/gpu-city' }),
  el('p', {}, 'elsayed.engineer/gpu-city'));
const present = el('button', { class: 'k-btn ghost wide-only', id: 'present', onclick: () => setPresenting(true) }, 'Presenter mode (P)');

function activate(i: number) {
  active = i;
  parts.forEach((p, k) => p.root.toggleAttribute('data-active', k === i));
  [...steps.querySelectorAll('a')].forEach((a, k) => (k === i ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current')));
}

function go(i: number) {
  const k = Math.max(0, Math.min(parts.length - 1, i));
  if (presenting()) {
    activate(k);
    history.replaceState(null, '', `#${parts[k].id}`);
  } else kit.glide(parts[k].target);
}

function setPresenting(on: boolean, fullscreen = true) {
  if (on) {
    // Start from the section on screen.
    const passed = parts.filter((p) => p.root.getBoundingClientRect().top < innerHeight / 2);
    activate(Math.max(0, passed.length - 1));
  }
  body.classList.toggle('presenting', on);
  if (on && fullscreen) document.documentElement.requestFullscreen?.().catch(() => {});
  if (!on) {
    if (document.fullscreenElement) document.exitFullscreen();
    parts[active].target.scrollIntoView();
  }
}

// The browser keeps the first Esc for itself when it leaves full screen, so treat that as leaving presenter mode too.
let keepPresenting = false;
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && presenting() && !keepPresenting) setPresenting(false);
  keepPresenting = false;
});

// Capture, so that these keys win over the ones of the page while presenting.
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const target = e.target as HTMLElement;
  const slider = target instanceof HTMLInputElement && target.type === 'range';
  if (target instanceof HTMLInputElement && !slider) return;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (!presenting()) {
    if (key === 'p') setPresenting(true);
    return;
  }
  const done = () => {
    e.preventDefault();
    e.stopPropagation();
  };
  if (key === 'Escape') return void (overlay.open || setPresenting(false));
  if (key === 't') return done();
  if (key === 'q') return done(), overlay.open ? overlay.close() : overlay.showModal();
  if (overlay.open) return;
  // Page Up and Page Down are what presentation remotes send.
  if (key === 'PageDown' || (key === 'ArrowRight' && !slider)) return done(), go(active + 1);
  if (key === 'PageUp' || (key === 'ArrowLeft' && !slider)) return done(), go(active - 1);
  if (key >= '1' && key <= '5') return done(), go(+key - 1);
  if (key === 'd') return done(), kit.theme.set(kit.theme.get() === 'light' ? 'dark' : 'light');
  if (key === 'r') {
    done();
    start(parts[active]);
    return parts[active].screen.visible?.(true);
  }
  if (key === 'f') {
    done();
    keepPresenting = !!document.fullscreenElement;
    document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {});
    return;
  }
  if (key === ' ') {
    done();
    target.blur();
    return parts[active].screen.space?.();
  }
  if (parts[active].screen.key?.(key)) done();
}, true);
// The space bar releases on keyup; without this it would also press a focused button.
addEventListener('keyup', (e) => presenting() && e.key === ' ' && e.preventDefault(), true);

// ---- all together -------------------------------------------------------------------------------------------------

document.getElementById('app')!.append(steps, parts[0].root, el('main', { class: 'k-main' }, ...parts.slice(1).map((p) => p.root), el('p', { class: 'enter' }, present)), keys, overlay);

const phone = innerWidth < 700;
const kit = mountKit({
  project: 'gpu-city',
  repo: data.source,
  // On a phone the dense shapes would sit right behind the text.
  sections: [
    { id: 'schedule', layout: phone ? 'scatter' : 'grid' },
    { id: 'training', layout: phone ? 'scatter' : 'clusters' },
    { id: 'formula', layout: 'scatter' },
    { id: 'project', layout: 'scatter' },
  ],
  commands: {
    run: { help: 'run the city', run: (_, { close }) => { close(); go(0); parts[0].screen.space?.(); } },
    '1f1b': { help: 'watch the 1F1B schedule', run: (_, { close }) => { close(); go(1); parts[1].screen.space?.(); } },
    present: { help: 'presenter mode, for a projector', run: (_, { close }) => { close(); setPresenting(true); } },
    qr: { help: 'show the QR code', run: (_, { close }) => { close(); overlay.showModal(); } },
  },
  quips: ['no GPU was harmed, two were kept waiting'],
  Lenis,
});

const paint = () => parts.forEach((p) => p.city?.setTheme(kit.theme.get()));
paint();
addEventListener('k-theme', paint);
parts.forEach(start);

const seen = new IntersectionObserver((entries) => {
  for (const e of entries) parts.find((p) => (p.stage ?? p.root) === e.target)?.screen.visible?.(e.isIntersecting);
}, { threshold: 0.3 });
parts.forEach((p) => seen.observe(p.stage ?? p.root));

const linked = parts.findIndex((p) => `#${p.id}` === location.hash);
if (new URLSearchParams(location.search).has('present')) {
  setPresenting(true, false);
  activate(Math.max(0, linked));
} else if (linked > 0) parts[linked].root.scrollIntoView();
addEventListener('hashchange', () => {
  const i = parts.findIndex((p) => `#${p.id}` === location.hash);
  if (i >= 0) presenting() ? activate(i) : parts[i].root.scrollIntoView();
});

if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol.startsWith('http'))
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
