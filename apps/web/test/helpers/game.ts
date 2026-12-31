// A whole game of the real engine, the same for the same seed: the person in seat 0 and three bots.
import { type Chance, createGame, type Die, runBots } from '@game/rules';

// mulberry32
export function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// `cash`: what every seat has at the start, instead of the rules' own.
export function game(seed: number, cash?: number) {
  const random = seeded(seed);
  const die = () => (1 + Math.floor(random() * 6)) as Die;
  const chance = (): Chance => ({ dice: [die(), die()], card: 'grandma', nerve: 100 });
  const fresh = createGame({
    mode: 'long',
    deal: null,
    seats: [
      { kind: 'human', name: 'Оля', piece: 'varenyk' },
      { kind: 'bot', bot: 'cautious', name: 'Пампушка', piece: 'melon' },
      { kind: 'bot', bot: 'steady', name: 'Борщик', piece: 'mug' },
      { kind: 'bot', bot: 'bold', name: 'Деруник', piece: 'corn' },
    ],
  });
  const start = { ...fresh, seats: fresh.seats.map((seat) => ({ ...seat, cash: cash ?? seat.cash })) };
  return { start, ...runBots(start, chance, [0]) };
}
