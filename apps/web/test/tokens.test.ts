// Contrast of the pairs of docs/design/design-system.md, measured from tokens.css itself (WCAG 2).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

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
  ['--color-text', '--color-action'],
  ['--color-text', '--color-action-hover'],
  ['--color-text', '--color-accent'],
  ['--color-gain', '--color-surface'],
  ['--color-loss', '--color-surface'],
  ...[0, 1, 2, 3].map((seat): [string, string] => ['--color-on-seat', `--c-seat-${seat}`]),
  ...[0, 1, 2, 3].map((seat): [string, string] => [`--c-seat-${seat}`, '--color-surface']),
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

  it('keeps colour values in the palette: every role points at it', () => {
    for (const [name = '', value] of declared) {
      if (name.startsWith('--color-')) expect(value).toMatch(/^var\(--c-[\w-]+\)$/);
    }
  });
});
