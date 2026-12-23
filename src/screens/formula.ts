import { el, svg } from '../ui/dom';
import type { Ctx, Screen } from './types';

const SOURCE =
  'https://github.com/aliyun/SimAI/blob/a57d765c5478f319c5f5ab6fdc53f9cc7f461743/astra-sim-alibabacloud/astra-sim/workload/Layer.cc#L734-L737';

const gpu = (x: number, name: string) =>
  svg('g', { class: 'd-gpu' },
    svg('rect', { x, y: 34, width: 62, height: 62, rx: 6 }),
    svg('text', { x: x + 31, y: 70 }, name));

function formulaDiagram() {
  return svg('svg', { viewBox: '0 28 400 102', class: 'diagram', role: 'img', 'aria-label': 'Two GPUs with nothing on the road between them, only a calculated time.' },
    gpu(6, 'GPU 1'), gpu(332, 'GPU 2'),
    svg('path', { d: 'M76 65H122M278 65H324', class: 'd-none' }),
    svg('rect', { x: 122, y: 34, width: 156, height: 62, rx: 6, class: 'd-card' }),
    svg('text', { x: 200, y: 61, class: 'd-strong' }, 'message size'),
    svg('text', { x: 200, y: 82 }, '× micro-batches'),
    svg('text', { x: 200, y: 122, class: 'd-note' }, 'No message is sent'));
}

function trafficDiagram() {
  const packets = (y: number, cls: string, xs: number[]) => xs.map((x) => svg('rect', { x, y, width: 13, height: 9, rx: 2, class: cls }));
  return svg('svg', { viewBox: '0 28 400 102', class: 'diagram', role: 'img', 'aria-label': 'Two GPUs exchanging packets in both directions through a network switch.' },
    svg('path', { d: 'M68 54H332M68 76H332', class: 'd-road' }),
    ...packets(49.5, 'd-f', [78, 98, 118, 138, 252, 272, 292]),
    ...packets(71.5, 'd-b', [104, 124, 144, 246, 266, 300]),
    gpu(6, 'GPU 1'), gpu(332, 'GPU 2'),
    svg('rect', { x: 164, y: 34, width: 72, height: 62, rx: 6, class: 'd-card' }),
    svg('text', { x: 200, y: 70 }, 'Switch'),
    svg('text', { x: 200, y: 122, class: 'd-note' }, 'Every packet travels and can wait'));
}

export function formula(ctx: Ctx): Screen {
  const row = (what: string, how: string) =>
    el('tr', {}, el('th', { scope: 'row' }, what), el('td', {}, how), el('td', { class: 'pending' }, 'Not measured yet'));
  ctx.panel.append(
    el('p', { class: 'lead' }, 'Does a formula predict pipeline traffic well enough, or do you have to simulate it?'),
    el('div', { class: 'two' },
      el('div', { class: 'k-card', 'data-k-reveal': true },
        el('h3', {}, 'Open-source SimAI today'),
        formulaDiagram(),
        el('p', {}, 'The cost of pipeline traffic is calculated from the message size, the number of micro-batches and an overlap ratio chosen by the user. The formula does not know when messages leave, or what else is on the network. ',
          el('a', { href: SOURCE, target: '_blank', rel: 'noopener' }, 'See it in the source'))),
      el('div', { class: 'k-card', 'data-k-reveal': true },
        el('h3', {}, 'The goal of this project'),
        trafficDiagram(),
        el('p', {}, 'Each GPU should send its activations and gradients in 1F1B order. astra-sim will turn them into network transfers, and ns-3 will simulate those packet by packet.'))),
    el('h3', {}, 'What will be measured'),
    el('div', { class: 'scroll' },
      el('table', { class: 'measures' }, el('tbody', {},
        row('Pipeline transfer time', 'ns-3 simulation against SimAI’s estimate'),
        row('Simulation time', 'With and without pipeline traffic'),
        row('Simulator memory', 'With and without pipeline traffic')))),
    el('p', { class: 'message' }, 'Results arrive with the final defense.'),
    el('div', { class: 'row next' }, el('button', { class: 'k-btn primary', id: 'to-project', onclick: ctx.next }, 'How the project gets there')),
  );
  return {};
}
