// The gift of a short game (rules.md section 8). The caller brings the randomness.
import { GROUPS } from './board.js';
import type { Deal } from './types.js';

// Cuts one item out of the list, any of them equally likely.
const draw = (from: number[], random: () => number) => from.splice(Math.floor(random() * from.length), 1)[0] as number;

export function drawDeal(random: () => number): Deal {
  const districts = [2, 3, 4, 5, 6];
  // A district for each of the 4 seats; one of its three places stays with the bank.
  return Array.from({ length: 4 }, () => {
    const places = [...(GROUPS[draw(districts, random)]?.spaces ?? [])];
    draw(places, random);
    return places as [number, number];
  });
}
