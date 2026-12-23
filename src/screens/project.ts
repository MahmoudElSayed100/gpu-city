import data from '../data/project.json';
import { el } from '../ui/dom';
import type { Ctx, Screen } from './types';

export function project(ctx: Ctx): Screen {
  ctx.panel.append(
    el('p', { class: 'lead' }, data.goal),
    el('div', { class: 'two' },
      el('div', { class: 'k-card', 'data-k-reveal': true },
        el('h3', {}, 'Method'),
        el('ol', { class: 'method' }, ...data.method.map((m) => el('li', {}, el('strong', {}, m.title), el('p', {}, m.text))))),
      el('div', { class: 'k-card', 'data-k-reveal': true },
        el('h3', {}, 'Milestones'),
        el('ul', { class: 'milestones' },
          ...data.milestones.map((m) =>
            el('li', { class: (m.status ?? 'none').replace(' ', '-') },
              el('b', {}, m.id),
              el('div', {}, el('strong', {}, m.title), el('p', {}, m.date)),
              m.status && el('span', { class: 'status' }, m.status[0].toUpperCase() + m.status.slice(1))))),
        el('p', { class: 'small' }, `Updated ${new Date(data.updated + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`))),
    el('h3', {}, 'Built on'),
    el('ul', { class: 'links' },
      ...data.links.map((l) => el('li', {}, el('a', { href: l.url, target: '_blank', rel: 'noopener' }, l.label), el('span', {}, l.note)))),
    el('p', { class: 'small foot' },
      'This page is a companion to the project. The city runs a simplified model, not SimAI.'),
  );
  return {};
}
