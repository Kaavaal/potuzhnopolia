// Everything random in a room: dice, cards, a bot's nerve and its name.
import { CARDS, type Chance, type Die } from '@game/rules';

export interface ChanceSource {
  next: () => Chance;
  random: () => number; // in [0, 1)
}
// The source of the call that starts at this version.
export type Chances = (version: number) => ChanceSource;

export function source(random: () => number): ChanceSource {
  const whole = (from: number, to: number) => from + Math.floor(random() * (to - from + 1));
  return {
    random,
    next: () => ({
      dice: [whole(1, 6) as Die, whole(1, 6) as Die],
      card: (CARDS[whole(0, CARDS.length - 1)] as (typeof CARDS)[number]).id,
      nerve: whole(85, 100),
    }),
  };
}

const secure = () => (crypto.getRandomValues(new Uint32Array(1))[0] as number) / 2 ** 32;

// mulberry32, from the FNV-1a hash of the text.
function seeded(text: string) {
  let state = 2166136261;
  for (const char of text) state = Math.imul(state ^ (char.codePointAt(0) as number), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

// With a seed the same game plays out every time. A decision is drawn from the seed, the version the call starts at and
// its place in the batch, so a room that slept or restarted in between draws the same.
export function chances(seed?: string): Chances {
  return (version) => {
    if (!seed) return source(secure);
    let decision = 0;
    return {
      random: seeded(`${seed}:${version}`),
      next: () => source(seeded(`${seed}:${version}:${decision++}`)).next(),
    };
  };
}
