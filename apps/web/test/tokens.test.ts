// Contrast of the pairs of docs/design/design-system.md, measured from tokens.css itself (WCAG 2).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SEAT_COLORS } from '../src/scene/index.js';

const css = readFileSync(new URL('../src/tokens.css', import.meta.url), 'utf8');
const declared = new Map(Array.from(css.matchAll(/(--[\w-]+):\s*([^;]+);/g), ([, name, value]) => [name, value]));

function colour(name: string): string {
  const value = declared.get(name);
  if (!value) throw new Error(`no token ${name}`);
  const alias = /^var\((--[\w-]+)\)$/.exec(value);
  return alias ? colour(alias[1] as string) : value;
}

function luminance(hex: string) {
  const [r = 0, g = 0, b = 0] = [1, 3, 5]
    .map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(text: string, ground: string) {
  const [low = 0, high = 0] = [luminance(colour(text)), luminance(colour(ground))].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

// [text role, ground role]
const pairs: [string, string][] = [
  ['--color-text', '--color-surface'],
  ['--color-text-muted', '--color-surface'],
  ['--color-text-muted', '--color-disabled'],
  ['--color-text', '--color-hover'],
  ['--color-text', '--color-tile'],
  ['--color-text-muted', '--color-tile'],
  ['--color-text', '--color-action'],
  ['--color-text', '--color-action-hover'],
  ['--color-text', '--color-accent'],
  ['--color-gain', '--color-surface'],
  ['--color-loss', '--color-surface'],
  ...[0, 1, 2, 3].map((seat): [string, string] => ['--color-on-seat', `--c-seat-${seat}`]),
  ...[0, 1, 2, 3].map((seat): [string, string] => [`--c-seat-${seat}`, '--color-surface']),
];

// The roles table of docs/design/design-system.md with the values of its palette.
const roles: [string, string][] = [
  ['--color-page', '#a9b985'],
  ['--color-surface', '#fffdf7'],
  ['--color-text', '#14262d'],
  ['--color-text-muted', '#4a5f66'],
  ['--color-border', '#14262d'],
  ['--color-action', '#ffce2e'],
  ['--color-action-hover', '#ffdc65'],
  ['--color-accent', '#ffce2e'],
  ['--color-disabled', '#e8e6dc'],
  ['--color-divider', '#dcd8cb'],
  ['--color-hover', '#e8e6dc'],
  ['--color-tile', '#efeadb'],
  ['--color-gain', '#0b6b3a'],
  ['--color-loss', '#a92b16'],
  ['--color-on-seat', '#ffffff'],
  ['--color-focus-ring', '#ffffff'],
];

// The colour as the eye with no green cones sees it (Machado 2009, full strength), and the distance of two colours
// (CIEDE2000).
type Three = [number, number, number];
const linear = (hex: string) =>
  [1, 3, 5]
    .map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as Three;
const times = (rows: Three[], [a, b, c]: Three) => rows.map(([x, y, z]) => x * a + y * b + z * c) as Three;
const deuteranopia = (rgb: Three) =>
  times(
    [
      [0.367322, 0.860646, -0.227968],
      [0.280085, 0.672501, 0.047413],
      [-0.01182, 0.04294, 0.968881],
    ],
    rgb,
  ).map((c) => Math.min(1, Math.max(0, c))) as Three;

function lab(rgb: Three): Three {
  const [x, y, z] = times(
    [
      [0.4124564 / 0.95047, 0.3575761 / 0.95047, 0.1804375 / 0.95047],
      [0.2126729, 0.7151522, 0.072175],
      [0.0193339 / 1.08883, 0.119192 / 1.08883, 0.9503041 / 1.08883],
    ],
    rgb,
  ).map((t) => (t > 216 / 24389 ? Math.cbrt(t) : (t * 24389) / 27 / 116 + 16 / 116)) as Three;
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function distance([l1, a1, b1]: Three, [l2, a2, b2]: Three) {
  const turn = 2 * Math.PI;
  const seven = (c: number) => Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7));
  const g = 1.5 - seven((Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2) / 2;
  const [c1, c2] = [Math.hypot(a1 * g, b1), Math.hypot(a2 * g, b2)];
  const [h1, h2] = [Math.atan2(b1, a1 * g), Math.atan2(b2, a2 * g)].map((h) => (h + turn) % turn) as [number, number];
  let apart = h2 - h1;
  if (Math.abs(apart) > Math.PI) apart -= Math.sign(apart) * turn;
  const hue = h1 + apart / 2;
  const [l, c] = [(l1 + l2) / 2, (c1 + c2) / 2];
  const t =
    1 -
    0.17 * Math.cos(hue - Math.PI / 6) +
    0.24 * Math.cos(2 * hue) +
    0.32 * Math.cos(3 * hue + Math.PI / 30) -
    0.2 * Math.cos(4 * hue - (63 * Math.PI) / 180);
  const light = (l2 - l1) / (1 + (0.015 * (l - 50) ** 2) / Math.sqrt(20 + (l - 50) ** 2));
  const chroma = (c2 - c1) / (1 + 0.045 * c);
  const tone = (2 * Math.sqrt(c1 * c2) * Math.sin(apart / 2)) / (1 + 0.015 * c * t);
  const degrees = (((hue + turn) % turn) * 360) / turn;
  const twist = -Math.sin((Math.PI / 3) * Math.exp(-(((degrees - 275) / 25) ** 2))) * 2 * seven(c);
  return Math.sqrt(light ** 2 + chroma ** 2 + tone ** 2 + twist * chroma * tone);
}

describe('the districts', () => {
  it('the distance of two colours is that of the paper (Sharma 2005)', () => {
    expect(distance([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 4);
    expect(distance([50, 2.5, 0], [56, -27, -3])).toBeCloseTo(31.903, 4);
    expect(distance([60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387])).toBeCloseTo(1.2644, 4);
  });

  it.each([0, 1, 2, 3, 4, 5, 6, 7])('the district %i and the next one differ by 20 or more, without green too', (n) => {
    const [one, next] = [n, (n + 1) % 8].map((group) => linear(colour(`--c-group-${group}`))) as [Three, Three];
    expect(distance(lab(one), lab(next))).toBeGreaterThanOrEqual(20);
    expect(distance(lab(deuteranopia(one)), lab(deuteranopia(next)))).toBeGreaterThanOrEqual(20);
  });
});

describe('tokens', () => {
  it.each(pairs)('%s on %s reads: 4.5 or more', (text, ground) => {
    expect(contrast(text, ground)).toBeGreaterThanOrEqual(4.5);
  });

  it('white on a seat has 4.65 or more, as the design system says', () => {
    for (const seat of [0, 1, 2, 3]) {
      expect(contrast('--color-on-seat', `--c-seat-${seat}`)).toBeGreaterThan(4.645);
    }
  });

  it('the scene paints a seat in the colour of the page', () => {
    expect(SEAT_COLORS).toEqual([0, 1, 2, 3].map((seat) => colour(`--c-seat-${seat}`)));
  });

  it.each(roles)('%s is %s', (role, value) => {
    expect(colour(role)).toBe(value);
  });
});
