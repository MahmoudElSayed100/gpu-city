import './styles.css';
import qr from './assets/qr.svg?url';
import { City } from './city/city';
import { formula } from './screens/formula';
import { opening } from './screens/opening';
import { project } from './screens/project';
import { scheduler } from './screens/scheduler';
import { training } from './screens/training';
import type { Ctx, Screen } from './screens/types';
import { el } from './ui/dom';
import { applyTheme, currentTheme, initialTheme } from './ui/theme';

const SCREENS: { id: string; name: string; make: (ctx: Ctx) => Screen }[] = [
  { id: 'city', name: 'The city', make: opening },
  { id: 'schedule', name: 'Be the scheduler', make: scheduler },
  { id: 'training', name: 'Change the training', make: training },
  { id: 'formula', name: 'Formula or reality?', make: formula },
  { id: 'project', name: 'The project', make: project },
];

const body = document.body;
const canvas = el('canvas', { 'aria-hidden': 'true' });
const stage = el('div', { class: 'stage' }, canvas, el('span', { class: 'model' }, 'Simplified model'));
const chart = el('div', { class: 'chart' });
const panel = el('div', { class: 'panel' });
const city = new City(canvas);

const themeButton = el('button', { class: 'theme', id: 'theme', onclick: () => setTheme(currentTheme() === 'dark' ? 'light' : 'dark', true) });
function setTheme(theme: 'dark' | 'light', remember: boolean) {
  applyTheme(theme, remember);
  city.setTheme(theme);
  themeButton.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
}
setTheme(initialTheme(), false);

let index = 0;
let screen: Screen = {};
const presenting = () => body.classList.contains('presenting');

const tabs = SCREENS.map((s, i) =>
  el('a', { href: `#${s.id}` }, el('b', {}, String(i + 1)), ' ', el('span', {}, s.name)));

const overlay = el('dialog', { class: 'qr', 'aria-label': 'QR code', onclick: () => overlay.close() },
  el('img', { src: qr, alt: 'QR code for elsayed.engineer/gpu-city' }),
  el('p', {}, 'elsayed.engineer/gpu-city'));

const ctx: Ctx = {
  city, chart, panel, presenting,
  next: () => go(index + 1),
};

function mount(i: number) {
  screen.destroy?.();
  index = i;
  chart.replaceChildren();
  panel.replaceChildren();
  body.dataset.screen = SCREENS[i].id;
  tabs.forEach((t, k) => (k === i ? t.setAttribute('aria-current', 'step') : t.removeAttribute('aria-current')));
  screen = SCREENS[i].make(ctx);
  scrollTo(0, 0);
  panel.scrollTop = 0;
}

function go(i: number) {
  const k = Math.max(0, Math.min(SCREENS.length - 1, i));
  if (k !== index) location.hash = SCREENS[k].id;
}
const fromHash = () => Math.max(0, SCREENS.findIndex((s) => s.id === location.hash.slice(1)));

function present(on: boolean) {
  body.classList.toggle('presenting', on);
  if (on) document.documentElement.requestFullscreen?.().catch(() => {});
  else if (document.fullscreenElement) document.exitFullscreen();
}

document.getElementById('app')!.append(
  el('header', {},
    el('a', { class: 'brand', href: '#city' }, 'GPU City'),
    el('nav', { 'aria-label': 'Steps' }, ...tabs),
    themeButton,
    el('button', { class: 'btn ghost small', id: 'present', title: 'Presenter mode (P)', onclick: () => present(true) }, 'Present')),
  el('main', {}, stage, chart, panel),
  el('footer', { class: 'keys', 'aria-hidden': 'true' },
    ...[['← →', 'step'], ['1–5', 'jump'], ['Space', 'play'], ['R', 'reset'], ['Q', 'QR code'], ['T', 'light or dark'], ['F', 'full screen'], ['Esc', 'leave']]
      .map(([k, t]) => el('span', {}, el('kbd', {}, k), ' ', t))),
  overlay,
);

addEventListener('hashchange', () => mount(fromHash()));

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (!presenting()) {
    if (key === 'p') present(true);
    return;
  }
  const target = e.target as HTMLElement;
  const slider = target instanceof HTMLInputElement;
  if (key === 'Escape') {
    if (!overlay.open) present(false);
    return;
  }
  const done = () => e.preventDefault();
  if (key === 'q') return done(), overlay.open ? overlay.close() : overlay.showModal();
  if (overlay.open) return;
  // Page Up and Page Down are what presentation remotes send.
  if (key === 'PageDown' || (key === 'ArrowRight' && !slider)) return done(), go(index + 1);
  if (key === 'PageUp' || (key === 'ArrowLeft' && !slider)) return done(), go(index - 1);
  if (key >= '1' && key <= '5') return done(), go(+key - 1);
  if (key === 't') return done(), themeButton.click();
  if (key === 'r') return done(), mount(index);
  if (key === 'f') {
    done();
    document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {});
    return;
  }
  if (key === ' ') {
    done();
    target.blur();
    screen.space?.();
    return;
  }
  if (screen.key?.(key)) done();
});
// The space bar releases on keyup; without this it would also press a focused button.
addEventListener('keyup', (e) => presenting() && e.key === ' ' && e.preventDefault());

if (new URLSearchParams(location.search).has('present')) body.classList.add('presenting');
mount(fromHash());

if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol.startsWith('http'))
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
