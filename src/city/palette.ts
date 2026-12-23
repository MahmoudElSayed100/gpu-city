/** Colours of the city by theme. Only the GPUs, their cubes and the traffic carry strong colour. */
export type Theme = 'dark' | 'light';
type Box = [top: string, left: string, right: string];

export interface Tone { base: string; light: string; dark: string; glow: string; text: string }

export interface Palette {
  F: Tone;
  B: Tone;
  ground: [string, string, string];
  plot: [fill: string, edge: string];
  /** Neighbourhood blocks: brightness of a face (-7 to 12) and distance (0 near, 1 far). */
  block: (v: number, far: number) => string;
  lamp: (strength: number) => string;
  kerb: string;
  road: string;
  edge: string;
  dash: string;
  plinth: Box;
  pad: Box;
  tower: Box;
  roof: Box;
  fin: Box;
  outline: string;
  corner: string;
  windowOff: [string, string];
  cube: Box;
  cab: Box;
  cabin: Box;
  halo: string;
  ink: string;
  strong: string;
  muted: string;
  /** Glows add light at night and tint by day. */
  glow: { mode: GlobalCompositeOperation; tower: number; vehicle: number };
}

const rgb = (r: number, g: number, b: number) => `rgb(${r},${g},${b})`;

export const PALETTES: Record<Theme, Palette> = {
  dark: {
    F: { base: '#3d8bfd', light: '#8fc0ff', dark: '#1f4f9e', glow: '61,139,253', text: '#8fc0ff' },
    B: { base: '#e0721f', light: '#ffb27a', dark: '#8a4210', glow: '224,114,31', text: '#ffb27a' },
    ground: ['#080812', '#0d0d1c', '#090914'],
    plot: ['#121226', '#1b1b34'],
    block: (v, far) => rgb(30 + v * 1.3 - far * 10, 30 + v * 1.3 - far * 10, 54 + v * 1.7 - far * 14),
    lamp: (s) => `rgba(190,190,235,${0.22 + s * 0.25})`,
    kerb: '#1a1a30',
    road: '#0a0a15',
    edge: 'rgba(139,127,245,.5)',
    dash: 'rgba(142,142,168,.5)',
    plinth: ['#25253f', '#1a1a30', '#141426'],
    pad: ['#202038', '#17172b', '#121222'],
    tower: ['#33335a', '#1d1d37', '#15152a'],
    roof: ['#29294a', '#20203c', '#19192f'],
    fin: ['#4a4a78', '#30305a', '#23234a'],
    outline: 'rgba(139,127,245,.55)',
    corner: 'rgba(139,127,245,.28)',
    windowOff: ['#0b0b17', '#090913'],
    cube: ['#d9e9ff', '#7fb4ff', '#4a86dd'],
    cab: ['#e8f1ff', '#9cc4ff', '#dcebff'],
    cabin: ['#ffe3cd', '#ffc79c', '#c9763a'],
    halo: '#07070d',
    ink: '#e9e9f2',
    strong: '#ffffff',
    muted: '#a3a3bb',
    glow: { mode: 'lighter', tower: 0.55, vehicle: 0.6 },
  },
  // By day the neighbourhood is pale and the GPUs stay dark, so lit windows still mean work.
  light: {
    F: { base: '#2470e8', light: '#7db4ff', dark: '#174fa8', glow: '36,112,232', text: '#1557bd' },
    B: { base: '#d0600f', light: '#ffb070', dark: '#8f3f06', glow: '208,96,15', text: '#a34806' },
    ground: ['#eeedf6', '#e6e5f2', '#ecebf5'],
    plot: ['#dddcec', '#cfcde3'],
    block: (v, far) => rgb(222 + v * 1.7 + far * 6, 221 + v * 1.7 + far * 6, 238 + v * 1.1 + far * 4),
    lamp: (s) => `rgba(120,116,170,${0.25 + s * 0.2})`,
    kerb: '#cbc9e0',
    road: '#a9a7c4',
    edge: 'rgba(83,74,183,.6)',
    dash: 'rgba(255,255,255,.85)',
    plinth: ['#c3c1dc', '#aeabcc', '#9d9abf'],
    pad: ['#cfcde4', '#b9b6d3', '#a8a5c6'],
    tower: ['#5f5c92', '#3d3a68', '#302d56'],
    roof: ['#6b68a0', '#4c497c', '#3d3a68'],
    fin: ['#8b88c0', '#625f98', '#4c497c'],
    outline: 'rgba(139,127,245,.9)',
    corner: 'rgba(139,127,245,.5)',
    windowOff: ['#26234a', '#1f1c3f'],
    cube: ['#a9cdff', '#3f87ee', '#1f5fc4'],
    cab: ['#f4f8ff', '#b9d5ff', '#e6f0ff'],
    cabin: ['#ffe6d2', '#ffcaa2', '#c9763a'],
    halo: '#f7f6fc',
    ink: '#16152b',
    strong: '#000000',
    muted: '#57557a',
    glow: { mode: 'source-over', tower: 0.4, vehicle: 0.55 },
  },
};
