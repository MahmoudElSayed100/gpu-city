import data from '../data/project.json';
import { el } from '../ui/dom';
import type { Ctx, Screen } from './types';

export function project(ctx: Ctx): Screen {
  ctx.panel.append(
    el('h1', {}, 'The project'),
    el('p', { class: 'lead' }, data.goal),
    el('div', { class: 'two' },
      el('section', {},
        el('h2', {}, 'Method'),
        el('ol', { class: 'method' }, ...data.method.map((m) => el('li', {}, el('strong', {}, m.title), el('p', {}, m.text))))),
      el('section', {},
        el('h2', {}, 'Milestones'),
        el('ul', { class: 'milestones' },
          ...data.milestones.map((m) =>
            el('li', { class: (m.status ?? 'none').replace(' ', '-') },
              el('b', {}, m.id),
              el('div', {}, el('strong', {}, m.title), el('p', {}, m.date)),
              m.status && el('span', { class: 'status' }, m.status[0].toUpperCase() + m.status.slice(1))))),
        el('p', { class: 'small' }, `Updated ${new Date(data.updated + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`))),
    el('h2', {}, 'Built on'),
    el('ul', { class: 'links' },
      ...data.links.map((l) => el('li', {}, el('a', { href: l.url, target: '_blank', rel: 'noopener' }, l.label), el('span', {}, l.note)))),
    el('p', { class: 'small foot' },
      'A project by ', el('a', { href: 'https://elsayed.engineer' }, 'Mahmoud El Sayed'), '. This page is a companion to it: the city runs a simplified model, not SimAI. ',
      el('a', { href: data.source, target: '_blank', rel: 'noopener' }, 'Source code')),
  );
  return {};
}
