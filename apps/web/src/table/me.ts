// The name and the piece this browser played with last, for the start screen and for a seat at a friend's table. A browser
// that blocks storage begins with the defaults.
import { cleanName, type Person, PIECES } from '@game/protocol';
import type { Piece } from '@game/rules';
import { uk } from '../i18n/uk.js';

const KEY = 'me';

export function remembered(): Person {
  const first = { name: uk.defaultName, piece: PIECES[0] as Piece };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Person>;
    return {
      name: (typeof saved.name === 'string' && cleanName(saved.name)) || first.name,
      piece: PIECES.find((piece) => piece === saved.piece) ?? first.piece,
    };
  } catch {
    return first;
  }
}

export function remember(me: Person) {
  try {
    localStorage.setItem(KEY, JSON.stringify(me));
  } catch {
    // Not remembered, the game starts all the same.
  }
}
