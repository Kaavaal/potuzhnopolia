// The way over the board: along the lane of a row, through the gap between a building and the one of the corner, past those who stand.
// The numbers are those of table-scene.js: X, Z are half of the inside of the ring. If the board gets another size, change them here.
import { Vector3 } from 'three';
const V = (x, z) => new Vector3(x, 0, z), X = 5.49, Z = 5.4, side = (i) => Math.floor(i / 10), corner = (i) => i % 10 === 0;
// between the near row and the walk inside, for both near corners: s is -1 at the start, 1 at the pound; from the front inwards
const gap = (s) => [[X + 0.16, Z + 1.8], [X + 0.09, Z + 1.15], [X + 0.07, Z + 0.35], [X - 0.36, Z - 0.12]].map(([x, z]) => [s * x, z]);
const inner = (i) => [(i === 20 ? 1 : -1) * (X - 0.32), -Z + 0.36];
/** `from` is the point where the piece stands and `start` its space; `slot(i, last)` gives the point on a space; `busy(i)` says that somebody stands there. */
export function boardRoute({ from, start, path, slot, busy = () => false }) {
  const points = [V(from.x, from.z)], tile = {}, add = (x, z, i) => { points.push(V(x, z)); if (i !== undefined) tile[points.length - 1] = i; };
  if (start === 10) gap(1).forEach((p) => add(...p)); else if (start === 0) add(...gap(-1)[0]); else if (corner(start)) add(...inner(start));
  path.forEach((i, n) => {
    const last = n === path.length - 1, p = slot(i, last);
    if (!corner(i)) { const off = !last && busy(i) ? 0.4 : 0; return add(p.x + [0, -off, 0, off][side(i)], p.z + [off, 0, off, 0][side(i)], i); }
    if (i === 10) { if (last) add(...gap(1)[0]); else gap(1).slice(1).forEach((q, k) => add(...q, k ? undefined : i)); }
    else if (i === 0) { const way = gap(-1).reverse(); (last ? way : way.slice(0, 3)).forEach((q, k) => add(...q, !last && k === 2 ? i : undefined)); }
    else add(...inner(i), last ? undefined : i);
    if (last) add(p.x, p.z, i);
  });
  return { points, tileAt: (n) => tile[n] };
}
/** From the space `start` to the pound (10): the inner walk, where nothing hides the truck. From "Евакуатор" (30), or from
 * the card space where the card "to the pound" was drawn: never across the town. */
export function towRoute(from, to, start = 30) {
  // in the near row the pound is just ahead: the truck stays in front of the buildings, as a piece that walks there
  const way = start < 10 ? [gap(1)[0]] : [
    ...(start >= 30 ? [[-X + 0.3, -Z + 0.5]] : []), ...(start > 20 ? [[X - 0.62, -Z + 0.62]] : []),
    [X - 0.62, Z - 0.75], [X + 0.05, Z + 0.3], [X + 0.1, Z + 1.2], [X + 0.3, Z + 1.85]];
  return [V(from.x, from.z), ...way.map((p) => V(...p)), V(to.x, to.z)];
}
/** Long ways go faster, without a limit: a card can send a piece almost a whole lap, and playback waits only 10 s for it. */
export const paceOf = (n) => Math.max(1, 0.86 + n * 0.05);
