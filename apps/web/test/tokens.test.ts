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
