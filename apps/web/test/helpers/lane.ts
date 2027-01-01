// Half of the inside of the ring, and the lane the pieces stand on, as table-scene.js has them (`ZONES`, `CORNER`): in the
// near row the lane is in front of the buildings, elsewhere it is the inner walk.
export const [X, Z] = [5.49, 5.4];
export function lane(i: number) {
  const side = Math.floor(i / 10);
  const along = ((i % 10) - 5) * (side % 2 ? 1.2 : 1.22);
  const [x, z] = [
    [along, Z + 1.08],
    [X - 0.53, -along],
    [-along, -Z + 0.54],
    [-X + 0.53, along],
  ][side] as [number, number];
  return { x, z };
}
