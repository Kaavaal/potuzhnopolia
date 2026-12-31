// docs/protocol.md section 1. A lone surrogate is not a character and would not survive the database.
export function cleanName(text: string): string | null {
  const name = text
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cs}\s]+/gu, ' ')
    .trim();
  const length = [...name].length;
  return length >= 1 && length <= 12 ? name : null;
}

export const sameName = (a: string, b: string) => a.toLocaleLowerCase('uk') === b.toLocaleLowerCase('uk');
