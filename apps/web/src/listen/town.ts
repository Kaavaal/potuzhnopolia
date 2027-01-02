// What a thing of the town says: to a press on it, and to a floor or the tow truck. Each goes through its own lines in
// turn. Nothing of it is needed to play, so a screen reader does not hear it. Over the finale it says nothing.
import type { TownLine } from '../over/town.js';
import type { SceneEvents } from '../scene/index.js';
import { TOWN } from '../talk/town.js';
import { showFor } from '../talk/when.js';

type Thing = Parameters<NonNullable<SceneEvents['onTown']>>[0];
const LINES: Record<string, readonly string[]> = TOWN;
// Said by themselves, not asked for.
const NEWS = ['floor', 'towJob'];

export function town(say: (line: TownLine) => void, { random = Math.random } = {}) {
  const next = new Map<string, number>();
  return ({ id, at }: Thing) => {
    const lines = LINES[id];
    if (!lines) return;
    const n = next.get(id) ?? Math.floor(random() * lines.length);
    next.set(id, (n + 1) % lines.length);
    const text = lines[n] as string;
    say({ text, at, ms: showFor(text), news: NEWS.includes(id) });
  };
}
