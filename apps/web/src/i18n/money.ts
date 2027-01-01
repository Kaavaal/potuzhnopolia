// The only place that writes a sum (design-spec.md section 2). Amounts are never negative here: a sign is the caller's.
const NBSP = '\u00a0';

// Short: «600 тис ₴», «1,26 млн ₴». Full: «2 100 000 ₴», for a card, the journal and a screen reader.
export function money(amount: number, full = false): string {
  if (full || amount === 0) return `${String(amount).replace(/\B(?=(\d{3})+$)/g, NBSP)}${NBSP}₴`;
  const [unit, word] = amount >= 1_000_000 ? [1_000_000, 'млн'] : [1_000, 'тис'];
  return `${String(Math.round(amount / (unit / 100)) / 100).replace('.', ',')}${NBSP}${word}${NBSP}₴`;
}

export const inFull = (amount: number) => money(amount, true);

// For a screen reader where it has to be a word: «1 150 000 гривень». Every sum of the game is round, so one form does.
export const inWords = (amount: number) => inFull(amount).replace('₴', 'гривень');

// Where the sign ₴ stands in a heading, or has no room (design-spec.md section 2).
export const bare = (amount: number) => money(amount).replace(/\u00a0₴$/, '');
