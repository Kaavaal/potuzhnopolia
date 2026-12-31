// The town in the middle of the ring. It lives by itself, answers a click and notices what happens in the game; it knows no rules.
// Everything still is one mesh. Everything that moves throws no shadow of its own but has a soft spot under it, so the shadow map is not redrawn.
import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Points, Quaternion, RingGeometry, ShaderMaterial, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { Kit } from './table-models.js';

const V = (x, y, z) => new Vector3(x, y, z), UP = V(0, 1, 0), PI = Math.PI, Y = 0.3, W = 4.65, D = 4.56, RX = 2.45, RZ = 2.2, R = 0.32, LANE = 0.2;
const smooth = (t) => t * t * (3 - 2 * t), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// shapes the kit does not have: a clock face, a hoop, a sloping plank, a bowl, a boat, a sail
const CLOCK = new CylinderGeometry(1, 1, 1, 16), HOOP = new TorusGeometry(1, 0.03, 5, 32), PLANK = new BoxGeometry(1, 1, 1), BOWL = new SphereGeometry(1, 8, 6);
const HULL = (() => { const g = new CylinderGeometry(0.5, 0.34, 1, 12); g.translate(0, 0.5, 0); return g; })(), SAIL = (() => { const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0], 3)); return g; })();
const C = {
  grass: '#a9cb7d', lawn: '#bcd98f', road: '#8f9ba1', line: '#f4ecd8', pave: '#ead8b4', kerb: '#d6c39b', water: '#6fb4c6', wood: '#b98552', trunk: '#8a5f3f', metal: '#69767c', glass: '#7fa9bb', lit: '#ffe08a', white: '#fbf5e6',
  wall: ['#f4d58d', '#a9d3e6', '#f3b199', '#c7e0b4', '#fbecd0', '#ecc4d2'], roof: ['#cf5f43', '#8a4f3d', '#3f8580', '#c98a3a', '#56789a'], leaf: ['#5ea552', '#7cb850', '#46905a'], cloth: ['#e2553f', '#3f7fc4', '#f0b52f', '#58a05a', '#9a68b8', '#f08a4a', '#2f9aa0', '#e07a9c'],
};

// ---- traffic: two one-way rings in the lanes of the streets round the square, right-hand. They never meet, only the outer one crosses the
// tram line, twice; there a car waits. A pure model without pictures, checked by itself.
export function traffic() {
  const L = W - 0.7, STOP = -1.05, legs = [[-L, STOP, 5], [STOP, L, 3], [L, STOP, 5], [STOP, -L, 3]].map(([a, b, rest]) => ({ a, b, go: Math.abs(b - a) / 0.5, rest })), lap = legs.reduce((n, l) => n + l.go + l.rest, 0);
  const tram = (t) => { t = ((t % lap) + lap) % lap; for (const l of legs) { if (t < l.go) return l.a + (l.b - l.a) * smooth(t / l.go); t -= l.go; if (t < l.rest) return l.b; t -= l.rest; } return -L; };
  const ring = (a, b, r, back) => {
    const w = 2 * (a - r), h = 2 * (b - r), q = (PI / 2) * r, len = 2 * w + 2 * h + 4 * q;
    const fwd = (s) => { // clockwise as seen from above, from the top left
      const seg = [[w, 0], [h, 1], [w, 2], [h, 3]], cor = [[1, -1], [1, 1], [-1, 1], [-1, -1]];
      for (const [l, n] of seg) { const f = n * PI / 2, [cx, cz] = cor[n]; if (s < l) return [[-a + r + s, -b, f], [a, -b + r + s, f], [a - r - s, b, f], [-a, b - r - s, f]][n]; s -= l; if (s < q) { const g = f + s / r; return [cx * (a - r) + Math.sin(g) * r, cz * (b - r) - Math.cos(g) * r, g]; } s -= q; }
      return [-a + r, -b, 0];
    };
    return { len, at: (s) => { s = ((s % len) + len) % len; if (!back) return fwd(s); const p = fwd(len - s); return [p[0], p[1], p[2] + PI]; }, cross: back ? [[0, -1, len - q, len], [0, 1, h + 2 * q + w + h + w + q, 0]] : [] };
  };
  const rings = [ring(RX - LANE, RZ - LANE, 0.45), ring(RX + LANE, RZ + LANE, 0.3, true)];
  // where the outer ring crosses the rails: both corners at the back, found on the ring itself
  { const o = rings[1]; o.cross = []; let on = false; for (let s = 0; s < 2 * o.len; s += 0.01) { const [x, z] = o.at(s), c = z < -(RZ + LANE) + 0.299 && Math.abs(x) > RX + LANE - 0.299; if (c && !on && s > 0.5) o.cross.push([s % o.len, 0, Math.sign(x)]); if (!c && on && o.cross.length) { const q = o.cross.at(-1); if (!q[1]) q[1] = q[0] + ((s - q[0]) % o.len + o.len) % o.len; } on = c; if (o.cross.length === 2 && o.cross[1][1]) break; } }
  const cars = [[0, 0.3], [0, 0.3], [0, 0.3], [1, 0.48], [1, 0.3], [1, 0.42], [1, 0.3]].map(([ring, len], k, all) => ({ k, ring, len, v: 0, s: 0, kind: k === 3 ? 'tow' : k === 5 ? 'bus' : 'car' }));
  for (const n of [0, 1]) { const own = cars.filter((c) => c.ring === n); own.forEach((c, q) => { c.s = (rings[n].len * (q + 0.35)) / own.length; }); }
  let time = 0;
  const step = (dt) => {
    time += dt;
    for (const c of cars) {
      const o = rings[c.ring], half = c.len / 2; let gap = 9, room = 9;
      for (const d of cars) if (d !== c && d.ring === c.ring) { const g = ((d.s - c.s) % o.len + o.len) % o.len - half - d.len / 2; if (g < gap) gap = g; }
      for (const [a, b, sx] of o.cross) { const to = ((a - 0.05 - c.s - half) % o.len + o.len) % o.len; if (to < 3 && to > 0) { let free = gap > to + (b - a) + c.len + 0.3; for (let t = 0; t < 5 && free; t += 0.25) if (Math.abs(tram(time + t) - sx * RX) < 1) free = false; if (!free) room = Math.min(room, to); } }
      const [, , h] = o.at(c.s), turn = Math.abs(((h / (PI / 2)) % 1 + 1) % 1 - 0.5) < 0.48, top = turn ? 0.3 : c.fast ? 0.7 : 0.46, want = Math.min(top, Math.max(0, (Math.min(gap - 0.12, room)) * 1.6));
      c.v = Math.min(want, c.v + dt * 0.5); c.s = (c.s + c.v * dt) % o.len;
    }
  };
  return { cars, rings, tram, step, get time() { return time; }, at: (c) => rings[c.ring].at(c.s) };
}

// ---- where a walker is at a moment: a closed way with stops
function way(pts, speed, stops = {}) {
  const legs = pts.map((p, i) => { const q = pts[(i + 1) % pts.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return { p, q, go: l / speed, rest: stops[i] || 0, yaw: Math.atan2(-(q[1] - p[1]), q[0] - p[0]) }; }), all = legs.reduce((n, l) => n + l.go + l.rest, 0);
  return (t) => { t = ((t % all) + all) % all; for (const l of legs) { if (t < l.rest) return [l.p[0], l.p[1], l.yaw, 0]; t -= l.rest; if (t < l.go) { const k = t / l.go; return [l.p[0] + (l.q[0] - l.p[0]) * k, l.p[1] + (l.q[1] - l.p[1]) * k, l.yaw, 1]; } t -= l.go; } return [...pts[0], 0, 0]; };
}
const round = (x, z, r, n = 14, dir = 1) => Array.from({ length: n }, (_, k) => [x + Math.cos((dir * k * 2 * PI) / n) * r, z + Math.sin((dir * k * 2 * PI) / n) * r]);
const box = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

export function addTown({ scene, paint, phone, still, camera, view }) {
  const k = new Kit(), wins = [], things = [], smoke = []; let n = 0;
  const y = Y, rnd = ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(41);
  const add = (id, r, at, o = {}) => { const t = { id, r, at: typeof at === 'function' ? at : () => at, t0: -99, ...o }; things.push(t); return t; };

  // ---- ground: kerbs, streets, lawns
  k.b(2 * W, 0.004, 2 * D, C.pave, 0, y, 0);
  const block = (x0, x1, z0, z1, c = C.grass, e = 0.09) => k.b(x1 - x0, 0.012, z1 - z0, C.kerb, (x0 + x1) / 2, y, (z0 + z1) / 2).b(x1 - x0 - 0.02, 0.016, z1 - z0 - 0.02, C.pave, (x0 + x1) / 2, y, (z0 + z1) / 2).b(x1 - x0 - 2 * e, 0.02, z1 - z0 - 2 * e, c, (x0 + x1) / 2, y, (z0 + z1) / 2);
  const xs = [-W, -RX - R, -RX + R, RX - R, RX + R, W], zs = [-D, -RZ - R, -RZ + R, RZ - R, RZ + R, D];
  for (const s of [-1, 1]) {
    k.b(2 * W, 0.005, 2 * R, C.road, 0, y + 0.002, s * RZ).b(2 * R, 0.005, 2 * D, C.road, s * RX, y + 0.002, 0);
    for (let q = -11; q <= 11; q++) { const u = q * 0.4; if (Math.abs(Math.abs(u) - RX) > 0.55 && s > 0) k.b(0.18, 0.003, 0.022, C.line, u, y + 0.006, s * RZ); if (Math.abs(Math.abs(u) - RZ) > 0.55) k.b(0.022, 0.003, 0.18, C.line, s * RX, y + 0.006, u); }
    for (const t of [-1, 1]) for (let q = -2; q < 3; q++) k.b(0.12, 0.003, 0.055, C.line, s * RX + s * -0.4, y + 0.006, t * RZ + q * 0.115).b(0.055, 0.003, 0.12, C.line, s * RX + q * 0.115, y + 0.006, t * RZ - t * 0.4);
  }
  for (const q of [-0.05, 0.05]) k.b(2 * W, 0.004, 0.014, '#5f6b71', 0, y + 0.007, -RZ + q);
  for (let i = 0; i < 6; i += 2) for (let j = 0; j < 6; j += 2) if (i !== 2 || j !== 2) block(xs[i], xs[i + 1], zs[j], zs[j + 1]);
  // the square: rings of paving, a flower bed in two corners, the deck for the dice stays free
  k.b(2 * (RX - R), 0.014, 2 * (RZ - R), C.kerb, 0, y, 0).b(2 * (RX - R) - 0.04, 0.018, 2 * (RZ - R) - 0.04, C.pave, 0, y, 0);
  for (let q = -5; q <= 5; q++) k.b(0.01, 0.0185, 2 * (RZ - R) - 0.05, '#dcc79e', q * 0.38, y, 0); for (let q = -4; q <= 4; q++) k.b(2 * (RX - R) - 0.05, 0.0185, 0.01, '#dcc79e', 0, y, q * 0.42);
  k.c(1.66, 0.026, '#c9a878', 0, y, 0, 1, 56).c(1.6, 0.03, '#efdcb6', 0, y, 0, 1, 56).c(1.3, 0.032, '#e7cfa2', 0, y, 0, 1, 56).c(1.24, 0.034, '#efdcb6', 0, y, 0, 1, 56);

  // ---- parts of the still town
  const tree = (x, z, s = 1, c = C.leaf[n++ % 3]) => k.c(0.028 * s, 0.17 * s, C.trunk, x, y, z, 0.8, 5).s(0.14 * s, c, x, y + 0.27 * s, z).s(0.1 * s, new Color(c).offsetHSL(0.01, 0, 0.05).getStyle(), x + 0.05 * s, y + 0.37 * s, z - 0.02).s(0.08 * s, c, x - 0.08 * s, y + 0.23 * s, z + 0.05);
  const bush = (x, z, c = C.leaf[n++ % 3]) => k.s(0.065, c, x, y + 0.04, z, 0.8).s(0.05, c, x + 0.07, y + 0.035, z + 0.02, 0.8);
  const bed = (x, z, r) => { k.c(r, 0.05, '#c39a68', x, y, z, 1, 14).c(r - 0.025, 0.055, '#6b9a4d', x, y, z, 1, 14); for (let q = 0; q < 9; q++) { const a = q * 2.4, d = (r - 0.05) * Math.sqrt(q / 9); k.s(0.026, C.cloth[(q * 3) % 8], x + Math.cos(a) * d, y + 0.075, z + Math.sin(a) * d); } };
  const lamp = (x, z) => k.c(0.022, 0.03, C.metal, x, y, z, 1, 6).c(0.012, 0.38, C.metal, x, y, z, 1, 5).s(0.042, C.lit, x, y + 0.4, z).c(0.05, 0.03, C.metal, x, y + 0.425, z, 0, 6);
  const bench = (x, z, a = 0) => { k.at.makeRotationY(a).setPosition(x, y + 0.02, z); k.b(0.27, 0.018, 0.09, C.wood, 0, 0.055, 0).b(0.27, 0.06, 0.016, C.wood, 0, 0.085, -0.04).b(0.018, 0.055, 0.08, C.metal, -0.1, 0, 0).b(0.018, 0.055, 0.08, C.metal, 0.1, 0, 0); k.at.identity(); };
  const house = (x, z, a, b, h, { flat, shop, smoke: sm, wall = C.wall[n % 6], roof = C.roof[(n * 2) % 5] } = {}) => {
    n++; const dark = new Color(wall).offsetHSL(0, 0, -0.12).getStyle(), f = z + b / 2;
    k.b(a, h, b, wall, x, y, z).b(a + 0.03, 0.04, b + 0.03, dark, x, y, z).b(a + 0.03, 0.022, b + 0.03, C.white, x, y + (shop ? 0.21 : 0.02), z);
    if (flat) k.b(a + 0.05, 0.05, b + 0.05, C.white, x, y + h, z).b(a - 0.03, 0.052, b - 0.03, roof, x, y + h, z).b(a * 0.26, 0.1, b * 0.3, dark, x + a * 0.2, y + h + 0.05, z - b * 0.12).b(a * 0.3, 0.012, b * 0.34, roof, x + a * 0.2, y + h + 0.15, z - b * 0.12).c(0.035, 0.09, C.metal, x - a * 0.28, y + h + 0.05, z - b * 0.2, 1, 7);
    else { k.g(a + 0.08, 0.24, b + 0.06, roof, x, y + h, z).b(0.05, 0.02, b + 0.07, C.white, x, y + h + 0.225, z).b(0.08, 0.17, 0.08, dark, x + a * 0.24, y + h + 0.06, z - b * 0.15).b(0.1, 0.02, 0.1, C.white, x + a * 0.24, y + h + 0.23, z - b * 0.15).b(0.09, 0.1, 0.012, C.white, x, y + h + 0.04, f + 0.031).b(0.06, 0.07, 0.014, C.glass, x, y + h + 0.055, f + 0.032); }
    if (sm) smoke.push([x + a * 0.24, y + h + 0.28, z - b * 0.15]);
    const nx = Math.max(2, Math.floor((a - 0.06) / 0.17)), dx = (a - 0.04) / nx;
    for (let v = shop ? 0.3 : 0.12, r = 0; v < h - 0.11; v += 0.19, r++) for (let q = 0; q < nx; q++) { const u = x - a / 2 + 0.02 + dx * (q + 0.5); if (!shop && !r && q === nx >> 1) { k.b(0.085, 0.16, 0.014, C.trunk, u, y, f).b(0.12, 0.012, 0.05, roof, u, y + 0.17, f + 0.02); continue; } k.b(0.092, 0.118, 0.01, C.white, u, y + v - 0.008, f).b(0.066, 0.092, 0.016, C.glass, u, y + v + 0.004, f); wins.push([u, y + v + 0.05, f + 0.011]); if (q % 2 && r) k.b(0.1, 0.03, 0.03, C.cloth[(n + q + r) % 8], u, y + v - 0.03, f + 0.018); }
    if (shop) { const m = Math.round(a / 0.075); k.b(a - 0.1, 0.13, 0.014, C.glass, x, y + 0.03, f).b(0.08, 0.17, 0.02, C.trunk, x + a * 0.3, y, f); for (let q = 0; q < m; q++) k.b(a / m, 0.02, 0.11, q % 2 ? C.white : shop, x - a / 2 + (a / m) * (q + 0.5), y + 0.185, f + 0.05); }
    add('house', Math.max(a, h) * 0.5, V(x, y + h * 0.55, f), { low: true, head: h * 0.55 + 0.25, win: [wins.length - 1, x, a] });
  };

  // ---- back row: an old street with a town hall, shops and a harbour
  const cx = (W + RX + R) / 2, cz = -(D + RZ + R) / 2, HX = -cx;
  k.b(1.1, 0.024, 0.52, C.pave, HX, y, -2.88); // the plaza before the hall
  k.b(1.02, 0.42, 0.5, C.wall[4], HX, y, -3.44).b(1.06, 0.03, 0.54, C.white, HX, y + 0.2, -3.44).g(0.56, 0.24, 1.1, C.roof[0], HX, y + 0.42, -3.44, PI / 2).b(0.32, 0.86, 0.3, '#fff3d9', HX, y, -3.24).b(0.37, 0.03, 0.35, C.white, HX, y + 0.62, -3.24).b(0.37, 0.03, 0.35, C.white, HX, y + 0.86, -3.24).c(0.24, 0.24, C.roof[2], HX, y + 0.88, -3.24, 0, 4);
  k.put(CLOCK, '#ffffff', HX, y + 0.74, -3.085, 0.105, 0.02, 0.105, PI / 2).b(0.014, 0.075, 0.01, '#2a3b42', HX, y + 0.74, -3.07).b(0.055, 0.014, 0.01, '#2a3b42', HX + 0.025, y + 0.735, -3.07).b(0.12, 0.2, 0.02, C.trunk, HX, y, -3.09).c(0.01, 0.3, C.metal, HX, y + 1.1, -3.24, 1, 5);
  for (const q of [-0.4, -0.26, 0.26, 0.4]) for (const v of [0.05, 0.25]) { k.b(0.09, 0.12, 0.012, C.white, HX + q, y + v, -3.19).b(0.064, 0.09, 0.016, C.glass, HX + q, y + v + 0.015, -3.19); wins.push([HX + q, y + v + 0.06, -3.179]); }
  bed(HX - 0.42, -2.86, 0.12); bed(HX + 0.42, -2.86, 0.12); lamp(HX - 0.68, -2.72); lamp(HX + 0.68, -2.72); house(HX - 0.75, -3.5, 0.34, 0.42, 0.42); house(HX + 0.74, -3.5, 0.34, 0.42, 0.5, { flat: true }); for (const x of [-0.8, -0.35, 0.3, 0.8]) tree(HX + x, -4.12, 0.7);
  add('clock', 0.26, V(HX, y + 0.72, -3.1), { head: 0.45 });
  house(-1.75, -3.42, 0.62, 0.52, 0.44, { smoke: true }); house(-1.04, -3.44, 0.6, 0.5, 0.62, { flat: true, shop: C.cloth[0] }); house(-0.34, -3.42, 0.62, 0.52, 0.42, { roof: C.roof[4] }); house(0.36, -3.44, 0.6, 0.5, 0.64, { flat: true, shop: C.cloth[1], wall: C.wall[0] }); house(1.06, -3.42, 0.62, 0.52, 0.44, { smoke: true, roof: C.roof[0] }); house(1.74, -3.44, 0.52, 0.5, 0.6, { flat: true, shop: C.cloth[3], wall: C.wall[1] });
  for (const x of [-1.4, -0.69, 0.71, 1.42]) tree(x, -3.12, 0.62); for (let q = 0; q < 8; q++) tree(-1.85 + q * 0.53, -4.1 - (q % 2) * 0.2, 0.62); for (const x of [-1.9, 0.05, 1.9]) lamp(x, -2.62);
  // the tram stop
  k.b(0.56, 0.02, 0.2, C.roof[2], -1.05, y + 0.32, -2.63).b(0.54, 0.2, 0.012, '#b9dbe6', -1.05, y + 0.09, -2.7).b(0.016, 0.32, 0.016, C.metal, -1.3, y, -2.7).b(0.016, 0.32, 0.016, C.metal, -0.8, y, -2.7).b(0.3, 0.02, 0.07, C.wood, -1.05, y + 0.08, -2.65).b(0.012, 0.4, 0.012, C.metal, -0.68, y, -2.6).b(0.1, 0.1, 0.012, C.cloth[1], -0.68, y + 0.36, -2.6);
  // the harbour: water with a beach, a pier, a lighthouse
  k.b(1.74, 0.022, 1.9, '#eed9a6', cx, y, cz).b(1.62, 0.026, 1.78, C.water, cx, y, cz).b(1.2, 0.027, 0.02, '#a5d6dd', cx + 0.1, y, cz + 0.62).b(0.5, 0.027, 0.02, '#a5d6dd', cx + 0.4, y, cz - 0.55).b(0.4, 0.027, 0.02, '#a5d6dd', cx - 0.5, y, cz + 0.2);
  k.b(0.15, 0.05, 0.95, C.wood, cx - 0.62, y + 0.02, cz + 0.34); for (let q = 0; q < 6; q++) k.b(0.16, 0.052, 0.012, '#94673d', cx - 0.62, y + 0.02, cz - 0.05 + q * 0.16); for (const q of [-0.08, 0.35, 0.78]) k.c(0.02, 0.11, C.trunk, cx - 0.54, y, cz + q, 1, 5);
  { const x = cx + 0.7, z = cz + 0.72; k.c(0.17, 0.05, '#c9b48b', x, y, z, 0.85, 10); for (let q = 0; q < 4; q++) k.c(0.095 - q * 0.011, 0.12, q % 2 ? C.white : C.cloth[0], x, y + 0.05 + q * 0.12, z, 0.89, 10); k.c(0.075, 0.02, C.metal, x, y + 0.53, z, 1, 10).c(0.045, 0.08, C.lit, x, y + 0.55, z, 1, 8).c(0.065, 0.07, C.cloth[0], x, y + 0.63, z, 0, 8); add('lighthouse', 0.24, V(x, y + 0.35, z), { head: 0.42 }); }

  // ---- left side: a yard with a football pitch and a coffee stand
  house(HX - 0.6, -1.4, 0.56, 0.46, 0.5, { smoke: true, roof: C.roof[2] }); house(HX + 0.08, -1.42, 0.6, 0.46, 0.66, { flat: true, wall: C.wall[2] });
  { const x = HX + 0.68, z = -1.36; k.b(0.3, 0.26, 0.24, C.cloth[6], x, y, z).b(0.24, 0.1, 0.02, '#2a3b42', x, y + 0.12, z + 0.115).b(0.32, 0.03, 0.14, C.wood, x, y + 0.1, z + 0.17).b(0.36, 0.02, 0.32, C.white, x, y + 0.26, z + 0.02).c(0.05, 0.12, C.white, x, y + 0.28, z, 1.25, 10).c(0.056, 0.05, '#8a5232', x, y + 0.31, z, 1.08, 10).c(0.065, 0.02, '#8a5232', x, y + 0.4, z, 1, 10); add('coffee', 0.22, V(x, y + 0.2, z + 0.1), { head: 0.36 }); }
  k.b(1.74, 0.024, 0.24, C.pave, HX, y, -0.84); for (const q of [-0.7, 0, 0.72]) lamp(HX + q, -0.66);
  const FZ = 0.42; k.b(1.56, 0.024, 1.06, '#83bb5e', HX, y, FZ); for (let q = 0; q < 6; q += 2) k.b(0.26, 0.026, 1.06, '#90c568', HX - 0.65 + q * 0.26, y, FZ);
  k.b(1.48, 0.028, 0.014, C.line, HX, y, FZ - 0.49).b(1.48, 0.028, 0.014, C.line, HX, y, FZ + 0.49).b(0.014, 0.028, 0.98, C.line, HX, y, FZ).b(0.014, 0.028, 0.98, C.line, HX - 0.74, y, FZ).b(0.014, 0.028, 0.98, C.line, HX + 0.74, y, FZ).t(0.15, 0.008, C.line, HX, y + 0.022, FZ);
  for (const s of [-1, 1]) { const gx = HX + s * 0.76; for (const q of [-0.17, 0.17]) k.c(0.013, 0.2, C.white, gx, y, FZ + q, 1, 6); k.b(0.02, 0.02, 0.36, C.white, gx, y + 0.19, FZ).b(0.012, 0.16, 0.34, '#dfe7dc', gx + s * 0.08, y, FZ); }
  bench(HX - 0.4, 1.14); bench(HX + 0.4, 1.14); for (const q of [-0.78, -0.28, 0.25, 0.76]) tree(HX + q, 1.5, 0.85); bush(HX - 0.52, 1.6); bush(HX + 0.5, 1.6);

  // ---- right side: a park with a fountain
  const PZ = -0.2; k.b(0.16, 0.024, 3.5, C.pave, cx, y, 0).b(1.72, 0.024, 0.16, C.pave, cx, y, PZ).c(0.76, 0.025, C.pave, cx, y, PZ, 1, 32).c(0.5, 0.026, '#dcc79e', cx, y, PZ, 1, 32);
  k.c(0.4, 0.075, '#d9c08f', cx, y, PZ, 0.97, 24).c(0.34, 0.08, C.water, cx, y, PZ, 1, 24).c(0.05, 0.16, '#d9c08f', cx, y, PZ, 0.7, 8).c(0.15, 0.03, '#d9c08f', cx, y + 0.16, PZ, 1.2, 14).c(0.15, 0.032, '#9ed3df', cx, y + 0.16, PZ, 1.02, 14).c(0.03, 0.1, '#d9c08f', cx, y + 0.18, PZ, 0.6, 7);
  for (const [a, b] of [[-0.62, -1.3], [0.62, -1.3], [0.55, 1.22], [-0.6, 0.86]]) bed(cx + a, b, 0.17); for (const [a, b, s] of [[-0.72, -0.86, 0.9], [0.74, -0.85, 1], [-0.32, -1.6, 0.8], [0.32, -1.62, 0.85], [0.78, 0.62, 0.9], [0.3, 1.6, 0.9], [-0.76, 1.55, 0.95], [0.82, 1.62, 0.7]]) tree(cx + a, b, s);
  bench(cx - 0.3, 0.72); bench(cx + 0.36, 0.72); for (const [a, b] of [[-0.17, -1.05], [0.17, 1.02]]) lamp(cx + a, b); bush(cx + 0.6, -0.55); bush(cx - 0.72, 0.32);
  add('fountain', 0.36, V(cx, y + 0.12, PZ), { head: 0.42 });

  // ---- front row, partly behind the near buildings: a big wheel, a market, a building site
  const WZ = 3.3, WH = 0.66; k.b(1.5, 0.024, 1.5, C.pave, HX, y, 3.3); for (const s of [-0.09, 0.09]) for (const q of [-0.24, 0.24]) { k.at.makeRotationZ(-Math.atan(q / WH) * -1).setPosition(HX + q, y, WZ + s); k.b(0.026, Math.hypot(q, WH), 0.026, C.cloth[1], 0, 0, 0); k.at.identity(); }
  k.b(0.3, 0.05, 0.3, C.kerb, HX, y, WZ).b(0.24, 0.22, 0.2, C.cloth[2], HX + 0.72, y, 2.82).g(0.28, 0.1, 0.24, C.cloth[0], HX + 0.72, y + 0.22, 2.82).b(0.12, 0.08, 0.01, '#2a3b42', HX + 0.72, y + 0.1, 2.925); for (const [a, b] of [[-0.78, 2.72], [-0.8, 4.1], [-0.2, 4.2], [0.45, 4.15], [0.8, 3.95]]) tree(HX + a, b, 0.8); bed(HX - 0.62, 3.95, 0.12);
  house(-1.62, 3.3, 0.6, 0.5, 0.42, { smoke: true, wall: C.wall[1], roof: C.roof[0] }); house(1.66, 3.3, 0.6, 0.5, 0.46, { flat: true, shop: C.cloth[7], wall: C.wall[4] });
  const MZ = 2.98, stall = (x, c, q0) => { k.b(0.38, 0.12, 0.18, C.wood, x, y, MZ).b(0.018, 0.34, 0.018, C.trunk, x - 0.18, y, MZ + 0.08).b(0.018, 0.34, 0.018, C.trunk, x + 0.18, y, MZ + 0.08).b(0.018, 0.38, 0.018, C.trunk, x - 0.18, y, MZ - 0.1).b(0.018, 0.38, 0.018, C.trunk, x + 0.18, y, MZ - 0.1); for (let q = 0; q < 6; q++) k.put(PLANK, q % 2 ? C.white : c, x - 0.175 + q * 0.07, y + 0.35, MZ - 0.02, 0.07, 0.014, 0.29, 0.16); for (let q = 0; q < 10; q++) k.s(0.026, C.cloth[(q0 + (q % 5)) % 8], x - 0.14 + (q % 5) * 0.07, y + 0.14, MZ + 0.055 - (q > 4) * 0.055); };
  k.b(2.3, 0.024, 0.95, C.pave, 0, y, 3.12); [[-0.62, C.cloth[0], 0], [0, C.cloth[1], 2], [0.62, C.cloth[2], 5]].forEach((a) => stall(...a)); for (const q of [-1.02, 1.02]) { k.b(0.16, 0.09, 0.12, C.wood, q, y, 2.92).s(0.045, C.cloth[5], q - 0.03, y + 0.1, 2.92).s(0.04, C.cloth[0], q + 0.04, y + 0.1, 2.93); } for (let q = 0; q < 9; q++) tree(-1.9 + q * 0.47, 4.05 + (q % 3) * 0.13, 0.75); lamp(-1.12, 2.72); lamp(1.12, 2.72);
  add('market', 0.62, V(0, y + 0.18, MZ), { head: 0.36, wide: true });
  { const x = cx - 0.12, z = 3.2; k.b(1.7, 0.024, 1.5, '#d8bd88', cx, y, 3.3); for (let f = 0; f < 3; f++) { k.b(0.86, 0.035, 0.6, '#cfcac0', x - 0.15, y + f * 0.24, z); if (f < 2) for (const a of [-0.38, 0, 0.38]) for (const b of [-0.25, 0.25]) k.b(0.045, 0.22, 0.045, '#bdb7ab', x - 0.15 + a, y + 0.03 + f * 0.24, z + b); } for (const a of [-0.5, -0.27, -0.03, 0.2]) k.b(0.014, 0.13, 0.014, '#8d5a44', x + a, y + 0.51, z - 0.24).b(0.014, 0.13, 0.014, '#8d5a44', x + a, y + 0.51, z + 0.24); k.b(0.22, 0.05, 0.14, '#c9684a', x - 0.3, y + 0.515, z - 0.05).b(0.4, 0.2, 0.03, '#c9684a', x - 0.36, y + 0.035, z + 0.26).b(0.3, 0.12, 0.03, '#c9684a', x - 0.4, y + 0.275, z + 0.26);
    for (let q = 0; q < 8; q++) k.b(0.2, 0.09, 0.016, q % 2 ? C.white : C.cloth[0], cx - 0.74 + q * 0.21, y + 0.03, 2.64); k.c(0.13, 0.11, '#e9cf8c', x - 0.42, y, z + 0.6, 0, 9).b(0.16, 0.07, 0.1, '#c9684a', x + 0.02, y, z + 0.58); }
  const crane = V(cx + 0.6, y + 1.02, 3.3); k.b(0.24, 0.05, 0.24, '#bdb7ab', crane.x, y, crane.z); for (const a of [-1, 1]) for (const b of [-1, 1]) k.b(0.018, 1, 0.018, '#f0b52f', crane.x + a * 0.045, y, crane.z + b * 0.045); for (let q = 0; q < 9; q++) k.b(0.1, 0.014, 0.1, '#f0b52f', crane.x, y + 0.08 + q * 0.11, crane.z);
  for (const [a, b] of [[-0.75, 4.15], [0.1, 4.2], [0.8, 4.1]]) tree(cx + a, b, 0.8);

  // ---- the square: lamps, benches, beds
  for (const a of [-1, 1]) { for (const b of [-1, 1]) lamp(a * 2.05, b * 1.8); bench(a * 1.77, 0.4, -a * PI / 2); bench(a * 1.77, -0.4, -a * PI / 2); bed(a * 1.62, -1.44, 0.17); }

  const base = new Mesh(k.merge(), paint); base.castShadow = base.receiveShadow = true; scene.add(base);

  // ---- what moves
  const solid = (kit, x = 0, yy = 0, z = 0) => { const m = new Mesh(kit.merge(), paint); m.position.set(x, yy, z); m.receiveShadow = true; scene.add(m); return m; };
  const many = (kit, count, tint) => { const m = new InstancedMesh(kit.merge(), paint, count); m.frustumCulled = false; if (tint) for (let q = 0; q < count; q++) m.setColorAt(q, new Color(tint(q))); scene.add(m); return m; };
  const m4 = new Matrix4(), rot = new Quaternion(), pos = V(0, 0, 0), sc = V(1, 1, 1), ZERO = new Matrix4().makeScale(0, 0, 0), eul = new Quaternion(), X1 = V(1, 0, 0), Z1 = V(0, 0, 1);
  const set = (im, q, x, yy, z, yaw = 0, s = 1, sy = s, tilt = 0) => { rot.setFromAxisAngle(UP, yaw); if (tilt) rot.multiply(eul.setFromAxisAngle(Z1, tilt)); im.setMatrixAt(q, m4.compose(pos.set(x, yy, z), rot, sc.set(s, sy, s))); };
  const T = traffic(), car = new Kit(), gear = new Kit();
  car.b(0.29, 0.07, 0.145, '#ffffff', 0, 0.03, 0).b(0.17, 0.02, 0.125, '#ffffff', -0.02, 0.145, 0).b(0.03, 0.045, 0.14, '#ffffff', 0.09, 0.09, 0);
  gear.b(0.16, 0.05, 0.12, '#4f7383', -0.02, 0.098, 0); for (const a of [-0.09, 0.09]) for (const b of [-0.07, 0.07]) gear.c(0.032, 0.022, '#2f3a3f', a, 0.032, b - 0.011, 1, 8, PI / 2); for (const b of [-0.05, 0.05]) gear.b(0.01, 0.025, 0.03, '#fff3b0', 0.146, 0.06, b).b(0.01, 0.025, 0.03, '#d8432f', -0.146, 0.06, b);
  const plain = T.cars.filter((c) => c.kind === 'car'), PAINTS = ['#e0604a', '#4f8fce', '#f3efe2', '#e8b33c', '#5aa877', '#8d6bb0'], bodies = many(car, plain.length, (q) => PAINTS[q]), gears = many(gear, plain.length);
  const bk = new Kit(); bk.b(0.42, 0.15, 0.16, '#f4c430', 0, 0.035, 0).b(0.36, 0.02, 0.15, '#fbf5e6', -0.01, 0.185, 0).b(0.34, 0.06, 0.166, '#4f7383', -0.02, 0.105, 0).b(0.012, 0.07, 0.13, '#4f7383', 0.208, 0.1, 0); for (const q of [-0.12, 0, 0.12]) bk.b(0.012, 0.062, 0.17, '#f4c430', q, 0.105, 0); for (const a of [-0.13, 0.13]) for (const b of [-0.08, 0.08]) bk.c(0.035, 0.022, '#2f3a3f', a, 0.035, b - 0.011, 1, 8, PI / 2); bk.b(0.012, 0.03, 0.12, '#2a3b42', 0.21, 0.165, 0); const bus = solid(bk);
  const tk = new Kit(); tk.b(0.5, 0.03, 0.15, '#4b565b', -0.01, 0.045, 0).b(0.14, 0.13, 0.155, '#ee7a2d', 0.17, 0.05, 0).b(0.07, 0.055, 0.16, '#4f7383', 0.195, 0.115, 0).b(0.3, 0.025, 0.15, '#e9e2d0', -0.09, 0.075, 0).b(0.03, 0.12, 0.03, '#ee7a2d', 0.075, 0.08, 0); for (const a of [-0.16, 0.16]) for (const b of [-0.075, 0.075]) tk.c(0.037, 0.022, '#2f3a3f', a, 0.037, b - 0.011, 1, 8, PI / 2); tk.b(0.05, 0.022, 0.11, '#3a4a50', 0.17, 0.18, 0); const tow = solid(tk);
  const ck = new Kit(); ck.b(0.25, 0.06, 0.13, '#d9483b', -0.1, 0.105, 0).b(0.13, 0.05, 0.11, '#4f7383', -0.11, 0.16, 0).b(0.12, 0.015, 0.11, '#d9483b', -0.11, 0.208, 0); const load = solid(ck); load.visible = false; const lk = new Kit(); lk.s(0.026, '#ffb01f', 0.17, 0.21, -0.03).s(0.026, '#ffb01f', 0.17, 0.21, 0.03); const beacon = solid(lk); beacon.visible = false;
  const rk = new Kit(); for (const x of [-0.31, 0.31]) { rk.b(0.59, 0.19, 0.17, '#d5503d', x, 0.05, 0).b(0.6, 0.045, 0.176, '#fbecd0', x, 0.09, 0).b(0.54, 0.03, 0.15, '#f1e4c6', x, 0.24, 0).b(0.4, 0.02, 0.1, '#8d999e', x, 0.265, 0); for (let q = -2; q < 3; q++) rk.b(0.082, 0.072, 0.178, '#55788a', x + q * 0.112, 0.148, 0); for (const q of [-0.2, 0.2]) rk.b(0.12, 0.05, 0.14, '#3c464a', x + q, 0.01, 0); } rk.b(0.06, 0.1, 0.1, '#3c464a', 0, 0.07, 0).b(0.018, 0.1, 0.018, '#3c464a', 0.3, 0.27, 0).b(0.14, 0.01, 0.02, '#3c464a', 0.3, 0.36, 0); for (const s of [-1, 1]) rk.b(0.01, 0.03, 0.05, '#fff3b0', s * 0.606, 0.075, 0); const tram = solid(rk);
  // people: a body that takes the colour of its clothes, and a head
  const pk = new Kit(), hk = new Kit(); pk.c(0.05, 0.11, '#ffffff', 0, 0.018, 0, 0.55, 8).s(0.032, '#ffffff', 0, 0.125, 0, 0.6).b(0.02, 0.065, 0.02, '#e4e0d8', 0.008, 0.05, 0.042).b(0.02, 0.065, 0.02, '#e4e0d8', 0.008, 0.05, -0.042); hk.s(0.036, '#f0c9a4', 0.004, 0.166, 0).s(0.037, '#5a3d2b', -0.008, 0.176, 0, 0.85).b(0.03, 0.02, 0.022, '#38444a', 0.006, 0, 0.018).b(0.03, 0.02, 0.022, '#38444a', 0.006, 0, -0.018);
  const folk = [], man = (id, f, o = {}) => { const p = { id, f, s: 1, ...o }; folk.push(p); return p; }, stand = (x, z, yaw = -PI / 2) => () => [x, z, yaw, 0];
  const walk = (f, m, all, id) => { for (let q = 0; q < m; q++) man(id, (t) => f(t + (all * q) / m)); };
  walk(way(box(-1.93, -1.72, 1.93, 1.72), 0.2, { 1: 4, 3: 5 }), 5, 82, 'person'); walk(way(box(-2, -2.98, 1.98, -2.84), 0.24, { 0: 3, 2: 4 }), 4, 41, 'person'); walk(way(round(cx, PZ, 0.63), 0.17, { 4: 5 }), 3, 27.6, 'person'); walk(way(box(-0.95, 3.22, 0.95, 3.42), 0.18, { 0: 3, 1: 3 }), 3, 29, 'person'); walk(way(box(HX - 0.78, -0.9, HX + 0.72, -0.78), 0.2, { 1: 5 }), 2, 21, 'person'); walk(way(box(HX - 0.64, 2.78, HX + 0.42, 3.72), 0.19, { 2: 4 }), 2, 25, 'person');
  man('granny', stand(-1.62, 1.5, 0.6), { s: 0.95 }); man('busker', stand(1.6, 1.46, -2)); man('fisher', stand(cx - 0.62, cz - 0.02, 0.4)); for (const x of [-0.62, 0, 0.62]) man('market', stand(x, MZ - 0.14)); man('coffee', stand(HX + 0.68, -1.2, PI / 2)); man('balloons', stand(cx - 0.62, 0.42)); man('crane', stand(cx - 0.32, 3.62)); man('crane', stand(cx + 0.36, 2.82)); man('person', stand(-1.16, -2.58)); man('person', stand(-0.94, -2.56));
  const KID = [[-0.4, -0.2], [0.42, 0.24], [-0.1, 0.3], [0.3, -0.3]], kid0 = folk.length; KID.forEach(([a, b], q) => man('football', (t) => [HX + a + Math.sin(t * 1.1 + q * 2) * 0.07, FZ + b + Math.cos(t * 1.4 + q) * 0.05, Math.atan2(-(ball.z - FZ - b), ball.x - HX - a), 1], { s: 0.74 }));
  const clothes = many(pk, folk.length, (q) => C.cloth[(q * 3 + 1) % 8]), heads = many(hk, folk.length), ball = V(HX, y, FZ);
  // hats, props held in hands: they stand still with their owners
  const xk = new Kit(); xk.c(0.045, 0.02, '#a8783f', 1.6, y + 0.2, 1.46, 0.9, 8).put(BOWL, '#c07a35', 1.55, y + 0.08, 1.5, 0.06, 0.03, 0.05, 1.2).b(0.12, 0.012, 0.016, '#7c4a24', 1.63, y + 0.11, 1.52, -0.5, 0.4).b(0.14, 0.03, 0.08, '#5a3a24', 1.44, y + 0.02, 1.58).c(0.05, 0.03, '#f3efe2', cx - 0.62, y + 0.19, cz - 0.02, 0.8, 8).b(0.34, 0.01, 0.01, '#7c5a36', cx - 0.42, y + 0.16, cz - 0.06, 0.2, 0.42); for (const x of [cx - 0.32]) xk.c(0.042, 0.03, '#f0b52f', x, y + 0.18, 3.62, 0.7, 8); xk.c(0.042, 0.03, '#f0b52f', cx + 0.36, y + 0.18, 2.82, 0.7, 8).c(0.04, 0.045, '#e2553f', -1.62, y + 0.16, 1.5, 0.75, 8); solid(xk);
  add('granny', 0.12, V(-1.62, y + 0.1, 1.5), { head: 0.16, man: folk.findIndex((p) => p.id === 'granny') }); add('busker', 0.13, V(1.6, y + 0.1, 1.46), { head: 0.16, man: folk.findIndex((p) => p.id === 'busker') }); add('fisher', 0.14, V(cx - 0.62, y + 0.12, cz - 0.02), { head: 0.16, man: folk.findIndex((p) => p.id === 'fisher') });
  folk.forEach((p, q) => { if (p.id === 'person') add('person', 0.1, () => { const [x, z] = p.f(now); return V(x, y + 0.1, z); }, { head: 0.16, man: q }); });
  add('football', 0.5, () => V(HX, y + 0.04, FZ), { head: 0.24, wide: true, low: true });
  // pigeons, balloons and the ball, the cat, the dog
  const bird = new Kit(); bird.s(0.03, '#8b98a8', 0, 0.036, 0, 0.8, 1.35).s(0.018, '#5f6d80', 0.036, 0.062, 0).b(0.035, 0.008, 0.03, '#6d7a8c', -0.045, 0.036, 0).b(0.014, 0.006, 0.008, '#f0b52f', 0.056, 0.06, 0); const NP = 9, flock = many(bird, NP), FL = V(-1.44, y + 0.02, 1.34); add('pigeons', 0.2, V(FL.x, y + 0.04, FL.z), { head: 0.14 });
  const orb = new Kit(); orb.s(1, '#ffffff'); const NB = phone ? 9 : 14, orbs = many(orb, NB, (q) => (q ? C.cloth[q % 8] : '#ffffff')); const BS = V(cx - 0.62, y + 0.4, 0.42); add('balloons', 0.18, V(BS.x, y + 0.24, BS.z), { head: 0.36, man: folk.findIndex((p) => p.id === 'balloons') });
  const kc = new Kit(); kc.s(0.045, '#e88b32', 0, 0.045, 0, 0.9, 1.4).s(0.034, '#e88b32', 0.065, 0.082, 0).c(0.013, 0.025, '#c96f1f', 0.062, 0.108, 0.018, 0, 4).c(0.013, 0.025, '#c96f1f', 0.062, 0.108, -0.018, 0, 4).b(0.016, 0.09, 0.016, '#c96f1f', -0.07, 0.04, 0, 0, 0.5).s(0.015, '#fff1dc', 0.094, 0.076, 0).b(0.012, 0.045, 0.06, '#c96f1f', 0, 0.045, 0); const cat = solid(kc); cat.scale.setScalar(1.35); const ROOFS = [V(-1.16, y + 0.68, -3.28), V(0.24, y + 0.7, -3.28)]; let catAt = 0, catFrom = 0; add('cat', 0.13, () => V(cat.position.x, cat.position.y + 0.05, cat.position.z), { head: 0.12 });
  const dk = new Kit(); dk.b(0.1, 0.045, 0.05, '#8a5a3a', 0, 0.035, 0).b(0.045, 0.05, 0.05, '#8a5a3a', 0.062, 0.065, 0).b(0.03, 0.022, 0.03, '#5a3a24', 0.095, 0.067, 0).b(0.012, 0.045, 0.012, '#5a3a24', -0.052, 0.07, 0, 0, 0.5).b(0.016, 0.035, 0.05, '#5a3a24', 0.035, 0, 0).b(0.016, 0.035, 0.05, '#5a3a24', -0.035, 0, 0); const dog = solid(dk), dogWay = way(round(cx, PZ, 0.52, 14, -1), 0.3, { 2: 3, 9: 4 }); add('dog', 0.13, () => V(dog.position.x, y + 0.06, dog.position.z), { head: 0.12 });
  // boats
  const hull = (c, sail) => { const b = new Kit(); b.put(HULL, c, 0, -0.01, 0, 0.36, 0.085, 0.15).b(0.24, 0.015, 0.09, '#f3e2bd', -0.01, 0.07, 0); if (sail) b.c(0.009, 0.46, C.trunk, 0.02, 0.05, 0, 1, 5).put(SAIL, '#fffaf0', 0.03, 0.12, 0, 0.17, 0.36, 1).put(SAIL, sail, 0.01, 0.12, 0, -0.12, 0.28, 1); else b.b(0.12, 0.09, 0.09, '#fbf5e6', -0.05, 0.08, 0).b(0.08, 0.035, 0.094, '#4f7383', -0.03, 0.12, 0).c(0.022, 0.09, c, -0.09, 0.16, 0, 1, 7); return solid(b); };
  const yacht = hull('#3f7fc4', '#f0b52f'), tug = hull('#d5503d'), sailing = way(round(cx + 0.18, cz - 0.05, 0.44, 24, -1), 0.13); tug.position.set(cx - 0.36, y + 0.02, cz + 0.4); tug.rotation.y = 0.25;
  add('boat', 0.2, () => yacht.position.clone().add(V(0, 0.15, 0)), { head: 0.4, k: 0 }); add('boat', 0.18, V(tug.position.x, y + 0.1, tug.position.z), { head: 0.24, k: 1 });
  // the big wheel, the crane, the flag
  const wk = new Kit(); for (const s of [-0.05, 0.05]) { wk.put(HOOP, '#fbf5e6', 0, 0, s, 0.5, 0.5, 0.5); for (let q = 0; q < 8; q++) wk.b(0.016, 0.49, 0.014, '#e8dcc0', 0, 0, s, 0, (q * PI) / 4); } wk.put(CLOCK, C.cloth[0], 0, 0, 0.08, 0.06, 0.06, 0.06, PI / 2); const wheel = solid(wk, HX, y + WH, WZ); const cab = new Kit(); cab.b(0.12, 0.05, 0.1, '#ffffff', 0, -0.13, 0).b(0.13, 0.018, 0.11, '#ffffff', 0, -0.035, 0).b(0.012, 0.09, 0.1, '#e4e0d8', -0.05, -0.12, 0).b(0.012, 0.09, 0.1, '#e4e0d8', 0.05, -0.12, 0); const cabs = many(cab, 8, (q) => C.cloth[q]); let spin = 0, spinV = 0.16; add('wheel', 0.5, V(HX, y + WH, WZ + 0.1), { head: 0.58, wide: true });
  const jk = new Kit(); jk.b(1.05, 0.03, 0.03, '#f0b52f', -0.32, 0.06, 0.03).b(1.05, 0.03, 0.03, '#f0b52f', -0.32, 0.06, -0.03).b(0.7, 0.02, 0.02, '#f0b52f', -0.36, 0.14, 0, 0, 0.09).b(0.1, 0.1, 0.1, '#f7d98a', 0, 0, 0).b(0.06, 0.05, 0.104, '#4f7383', -0.03, 0.035, 0).b(0.14, 0.09, 0.1, '#bdb7ab', 0.17, 0.02, 0).b(0.02, 0.2, 0.02, '#f0b52f', 0, 0.06, 0); for (let q = 0; q < 6; q++) jk.b(0.012, 0.012, 0.07, '#f0b52f', -0.12 - q * 0.12, 0.068, 0); const jib = solid(jk, crane.x, crane.y, crane.z); const hook = new Kit(); hook.b(0.008, 1, 0.008, '#3c464a', 0, -1, 0); const rope = solid(hook), bl = new Kit(); bl.b(0.16, 0.05, 0.1, '#cfcac0', 0, -0.05, 0); const slab = solid(bl); add('crane', 0.34, () => V(crane.x - 0.1, y + 0.75, crane.z), { head: 0.6 });
  const fk = new Kit(); fk.b(0.17, 0.05, 0.008, '#2f74c9', 0.085, 0.05, 0).b(0.17, 0.05, 0.008, '#ffd23c', 0.085, 0, 0); const flag = solid(fk, HX, y + 1.29, -3.24);
  add('tram', 0.34, () => V(tram.position.x, y + 0.15, -RZ), { head: 0.36, wide: true }); T.cars.forEach((c) => add(c.kind, c.kind === 'car' ? 0.17 : 0.22, () => { const [x, z] = T.at(c); return V(x, y + 0.08, z); }, { head: 0.22, car: c }));

  // ---- lit windows, soft spots under everything that moves, water and smoke that the GPU moves by itself
  const lk2 = new Kit(); lk2.b(0.066, 0.092, 0.006, C.lit, 0, -0.046, 0); const lights = many(lk2, wins.length), lit = new Uint8Array(wins.length).fill(2); let allLit = -1;
  const shadeN = folk.length + T.cars.length + 6, shade = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-PI / 2), new ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, vertexShader: 'varying vec2 u; void main(){ u = uv - .5; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; void main(){ float a = 1. - smoothstep(.2, .5, length(u)); gl_FragColor = vec4(.08, .14, .16, a * .34); }' }), shadeN); shade.frustumCulled = false; shade.renderOrder = 1; scene.add(shade);
  const spot = (q, x, z, w, d, yaw = 0, h = y + 0.032) => { shade.setMatrixAt(q, m4.compose(pos.set(x + 0.03, h, z - 0.035), rot.setFromAxisAngle(UP, yaw), sc.set(w, 1, d))); };
  const flowN = phone ? 46 : 84, puffN = smoke.length * 5, all = flowN + puffN, a1 = new Float32Array(all * 3), a2 = new Float32Array(all * 3), a3 = new Float32Array(all * 4), a4 = new Float32Array(all * 3);
  for (let q = 0; q < all; q++) { const w = q < flowN; if (w) { const top = q % 3 === 0, a = rnd() * 6.28, r = top ? 0.24 : 0.52; a1.set([cx + (top ? 0 : Math.cos(a) * 0.17), y + (top ? 0.28 : 0.19), PZ + (top ? 0 : Math.sin(a) * 0.17)], q * 3); a2.set([Math.cos(a) * r * 0.5, top ? 1.05 : 0.1, Math.sin(a) * r * 0.5], q * 3); a3.set([rnd(), top ? 0.62 : 0.36, 0.036, 3.4], q * 4); new Color(q % 2 ? '#e9fbff' : '#a9dfee').toArray(a4, q * 3); } else { const p = smoke[Math.floor((q - flowN) / 5)]; a1.set(p, q * 3); a2.set([0.05, 0.13, -0.02], q * 3); a3.set([(q % 5) / 5, 3.4, 0.13, 0], q * 4); new Color('#f4efe6').toArray(a4, q * 3); } }
  const fg = new BufferGeometry(); fg.setAttribute('position', new Float32BufferAttribute(a1, 3)); fg.setAttribute('aV', new Float32BufferAttribute(a2, 3)); fg.setAttribute('aK', new Float32BufferAttribute(a3, 4)); fg.setAttribute('aC', new Float32BufferAttribute(a4, 3));
  const fu = { uT: { value: 0 }, uH: { value: 1 } }, flow = new Points(fg, new ShaderMaterial({ uniforms: fu, vertexShader: 'attribute vec3 aV, aC; attribute vec4 aK; uniform float uT, uH; varying vec3 c; void main(){ c = aC; float k = fract(uT / aK.y + aK.x), t = k * aK.y; vec3 p = position + aV * t; p.y -= aK.w * t * t * .5; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); float s = aK.w > .1 ? 1. : smoothstep(0., .3, k) * (1. - smoothstep(.5, 1., k)); gl_PointSize = aK.z * s * projectionMatrix[1][1] * uH * .5 / gl_Position.w; }', fragmentShader: 'varying vec3 c; void main(){ if (length(gl_PointCoord - .5) > .5) discard; gl_FragColor = vec4(c, 1.);\n#include <colorspace_fragment>\n}' })); flow.frustumCulled = false; scene.add(flow);
  const halo = new Mesh(new RingGeometry(0.8, 1, 40).rotateX(-PI / 2), new MeshBasicMaterial({ color: '#ffce2e', transparent: true, depthTest: false })); halo.renderOrder = 5; halo.visible = false; scene.add(halo);

  // ---- life
  let now = 0, last = 0, hover = null, glint = null, glintAt = 9, fx = null, cheer = -9, scare = -9, floorAt = -9, towT = -99, party = -9, loose = [], paint2 = null;
  const wave = (t0, len) => { const q = (now - t0) / len; return q >= 0 && q < 1 ? Math.sin(q * PI) : 0; }, hot = (id) => Math.max(...things.filter((t) => t.id === id).map((t) => t.t0));
  const tone = new Color();
  const place = (dt) => {
    // cars, tram
    let sN = 0, p = 0; const honk = (c) => { const t = c.thing; return t ? wave(t.t0, 0.5) * 0.06 : 0; };
    for (let left = Math.min(dt, 0.2); left > 0; left -= 0.05) T.step(Math.min(0.05, left));
    for (const c of T.cars) {
      const [x, z, h] = T.at(c), up = y + 0.01 + honk(c); spot(sN++, x, z, c.len + 0.1, 0.24, -h, y + 0.012);
      if (c.kind === 'car') { set(bodies, p, x, up, z, -h); set(gears, p++, x, up, z, -h); }
      else { const m = c.kind === 'bus' ? bus : tow; m.position.set(x, up, z); m.rotation.y = -h; if (m === tow) { const job = now - towT < 26; c.fast = job; load.visible = job; beacon.visible = (job || now - hot('tow') < 2) && Math.sin(now * 14) > 0; for (const o of [load, beacon]) { o.position.copy(m.position); o.rotation.y = m.rotation.y; } } }
    }
    const tx = T.tram(T.time); tram.position.set(tx, y + 0.012 + wave(hot('tram'), 0.4) * 0.04, -RZ); tram.rotation.z = Math.sin(now * 26) * 0.02 * wave(hot('tram'), 0.8); spot(sN++, tx, -RZ, 1.34, 0.27, 0, y + 0.013);
    // the ball goes from kid to kid; after a click it flies into the goal
    const goal = now - hot('football'), pass = 1.3, i = Math.floor(now / pass), kick = [0, 1, 2, 3, 1, 0, 3, 2], a = KID[kick[i % 8]], b = KID[kick[(i + 1) % 8]], q = smooth((now % pass) / pass);
    if (goal >= 0 && goal < 1.9) { const g = Math.min(1, goal / 0.55); ball.set(HX + 0.1 + 0.68 * g, y + 0.04 + Math.sin(g * PI) * 0.2, FZ + 0.1 * (1 - g)); } else ball.set(HX + a[0] + (b[0] - a[0]) * q, y + 0.045 + Math.sin(q * PI) * 0.05, FZ + a[1] + (b[1] - a[1]) * q);
    // people
    folk.forEach((o, w) => {
      const [x, z, yaw, go] = o.f(now), t = things.find((e) => e.man === w), own = t ? wave(t.t0, 0.6) * 0.14 : 0, step = go ? Math.abs(Math.sin(now * 7 + w)) * 0.014 : 0, joy = Math.max(now - cheer < 2.4 || now < party ? Math.abs(Math.sin(now * 6 + w * 1.7)) * 0.09 * (w % 3 ? 1 : 0.5) : 0, w >= kid0 && goal >= 0.5 && goal < 1.9 ? Math.abs(Math.sin(now * 9 + w)) * 0.1 : 0), yy = y + 0.022 + step + own + joy, tilt = go ? Math.sin(now * 7 + w) * 0.05 : Math.sin(now * 1.3 + w) * 0.03;
      set(clothes, w, x, yy, z, yaw, o.s, o.s, tilt); set(heads, w, x, yy, z, yaw, o.s, o.s, tilt); spot(sN++, x, z, 0.17 * o.s, 0.14 * o.s);
    });
    for (const im of [bodies, gears, clothes, heads]) im.instanceMatrix.needsUpdate = true;
    // pigeons peck; when frightened they make a circle over the square's corner
    const fly = now - Math.max(scare, hot('pigeons'));
    for (let w = 0; w < NP; w++) { const h1 = Math.sin(w * 12.9) * 0.5 + 0.5, an = w * 0.7 + Math.floor(now / (2 + h1) + h1) * 1.3, r1 = 0.2 * Math.sqrt((w + 0.6) / NP), k1 = clamp((fly - w * 0.04) / 3.2, 0, 1), air = k1 > 0 && k1 < 1 ? Math.sin(k1 * PI) : 0, c2 = k1 * 6.28 + w * 0.3, x = FL.x + Math.cos(w * 2.4) * r1 + Math.sin(c2) * 0.9 * air * (fly >= 0 ? 1 : 0), z = FL.z + Math.sin(w * 2.4) * r1 * 0.75 - 0.35 * air * (1 + Math.cos(c2)); set(flock, w, x, FL.y + air * (0.5 + h1 * 0.25), z, air ? c2 + 1.5 : an, 1 + air * 0.35, 1 + (air ? Math.sin(now * 30 + w) * 0.45 : 0), air ? 0 : -Math.max(0, Math.sin(now * 5 + w * 2)) * 0.4); } flock.instanceMatrix.needsUpdate = true;
    // orbs: 0 the ball, 1-3 balloons in the hand, others are let go
    set(orbs, 0, ball.x, ball.y, ball.z, now * 6, 0.034); for (let w = 1; w < 4; w++) { const s = Math.sin(now * 1.1 + w) * 0.02; set(orbs, w, BS.x + (w - 2) * 0.075 + s, BS.y + (w % 2) * 0.05, BS.z + s, 0, 0.055, 0.066); }
    for (let w = 4; w < NB; w++) { const l = loose[w - 4], q2 = l ? (now - l.t) / 4.5 : 2; if (q2 >= 0 && q2 < 1) set(orbs, w, l.x + Math.sin(now * 1.3 + w) * 0.08, l.y + q2 * 2.1, l.z, 0, 0.062 * Math.min(1, (1 - q2) * 5), 0.074 * Math.min(1, (1 - q2) * 5)); else orbs.setMatrixAt(w, ZERO); } orbs.instanceMatrix.needsUpdate = true;
    // cat and dog
    const jump = clamp((now - catFrom) / 0.9, 0, 1), from = ROOFS[1 - catAt], to = ROOFS[catAt]; cat.position.lerpVectors(from, to, smooth(jump)); cat.position.y += Math.sin(jump * PI) * 0.36; cat.rotation.set(0, (catAt ? 0 : PI) * (jump < 1 ? 1 : 0) + (jump < 1 ? 0 : -0.9 + Math.sin(now * 0.4) * 0.5), jump < 1 ? (0.5 - jump) * 0.9 : 0);
    const [dx, dz, dy, dg] = dogWay(now); dog.position.set(dx, y + 0.022 + (dg ? Math.abs(Math.sin(now * 12)) * 0.016 : 0) + wave(hot('dog'), 0.5) * 0.12, dz); dog.rotation.y = dy; spot(sN++, dx, dz, 0.17, 0.1, dy);
    // boats
    const [bx, bz, by] = sailing(now); yacht.position.set(bx, y + 0.028 + Math.sin(now * 1.5) * 0.007, bz); yacht.rotation.set(Math.sin(now * 1.1) * 0.05 + wave(hot('boat'), 0.9) * 0.2, by + 0.1, 0); tug.position.y = y + 0.028 + Math.sin(now * 1.2 + 1) * 0.007 + wave(hot('boat'), 0.5) * 0.03;
    // wheel, crane, flag
    const fast = now - hot('wheel') < 3.5 || now < party; spinV += ((fast ? 1.5 : 0.16) - spinV) * Math.min(1, dt * 1.6); spin += spinV * dt; wheel.rotation.z = -spin; for (let w = 0; w < 8; w++) { const an = -spin + (w * PI) / 4; set(cabs, w, HX + Math.cos(an) * 0.5, y + WH + Math.sin(an) * 0.5 + 0.03, WZ, 0, 1, 1, Math.sin(now * 2 + w) * 0.1 * Math.min(1, spinV)); } cabs.instanceMatrix.needsUpdate = true;
    const work = now - Math.max(floorAt, hot('crane')), wq = clamp(work / 4, 0, 1), swing = 0.35 + Math.sin(now * 0.22) * 0.25 + (wq > 0 && wq < 1 ? Math.sin(wq * PI) * -0.8 : 0), drop = 0.32 + Math.sin(now * 0.3) * 0.08 + (wq > 0 && wq < 1 ? Math.sin(wq * PI * 2) ** 2 * 0.22 : 0); jib.rotation.y = swing; const ex = crane.x - Math.cos(swing) * 0.72, ez = crane.z + Math.sin(swing) * 0.72; rope.position.set(ex, crane.y + 0.06, ez); rope.scale.y = drop; slab.position.set(ex, crane.y + 0.06 - drop, ez); slab.rotation.y = swing;
    flag.rotation.y = -0.5 + Math.sin(now * 2.2) * 0.35; shade.count = sN; shade.instanceMatrix.needsUpdate = true;
    // windows go on and off one by one; everybody looks out when there is something to see
    const every = now < party || now - cheer < 3 ? 1 : 0, beat = every ? -7 : Math.floor(now / 2.5); if (beat !== allLit) { allLit = beat; let ch = false; for (let w = 0; w < wins.length; w++) { const own = things.some((t) => t.win && now - t.t0 < 5 && w <= t.win[0] && Math.abs(wins[w][0] - t.win[1]) < t.win[2] / 2 && w > t.win[0] - 9), v = every || own || Math.sin(w * 78.2 + Math.floor((beat + w) / 9) * 3.7) > 0.45 ? 1 : 0; if (v !== lit[w]) { lit[w] = v; ch = true; if (v) lights.setMatrixAt(w, m4.makeTranslation(...wins[w])); else lights.setMatrixAt(w, ZERO); } } if (ch) lights.instanceMatrix.needsUpdate = true; }
  };
  const letGo = (at, m, c) => { for (let q = 0; q < m; q++) { if (loose.length >= NB - 4) loose.shift(); loose.push({ x: at.x + (rnd() - 0.5) * 0.5 * (m > 1), y: at.y, z: at.z + (rnd() - 0.5) * 0.3 * (m > 1), t: now + q * 0.25 }); } if (c) { for (let q = 4; q < NB; q++) orbs.setColorAt(q, tone.set(q % 3 ? c : '#ffffff')); orbs.instanceColor.needsUpdate = true; } };
  const splash = (at, m, c, v, size = 0.06) => { if (!fx || still()) return; for (let q = 0; q < m; q++) { const a = rnd() * 6.28, r = 0.25 + rnd() * 0.6; fx.put(2, at, V(Math.cos(a) * r, v * (0.6 + rnd() * 0.5), Math.sin(a) * r), Array.isArray(c) ? c[q % c.length] : c, { life: 0.5 + rnd() * 0.4, size: size * (0.7 + rnd() * 0.6), g: 5, drag: 1.2, floor: y + 0.03 }); } fx.keep(); };

  // what a thing does besides its hop
  const ACT = {
    fountain: (p) => splash(V(p.x, y + 0.3, p.z), 40, ['#e9fbff', '#9ed9ea', '#ffffff'], 2.6, 0.075), market: (p) => splash(V(p.x, y + 0.25, p.z), 14, [C.cloth[0], C.cloth[5], C.cloth[3], C.cloth[2]], 2.2, 0.085), tram: (p) => splash(V(p.x + 0.3, y + 0.4, p.z), 8, C.lit, 1.4, 0.05), cat: () => { catAt = 1 - catAt; catFrom = now; }, balloons: () => letGo(BS, 1), boat: (p) => splash(V(p.x, y + 0.1, p.z), 14, ['#e9fbff', '#9ed9ea'], 1.5, 0.06), lighthouse: (p) => splash(V(p.x, y + 0.6, p.z), 12, C.lit, 1.1, 0.07), coffee: (p) => splash(V(p.x, y + 0.45, p.z), 7, '#fffaf0', 0.9, 0.09), busker: (p) => splash(V(p.x, y + 0.25, p.z), 6, [C.cloth[4], C.cloth[2], C.cloth[6]], 1.5, 0.07), clock: (p) => splash(V(p.x, y + 0.95, p.z), 12, ['#ffce2e', '#ffffff'], 1.5, 0.06), house: () => { allLit = -1; }, football: () => {},
  };
  T.cars.forEach((c) => { c.thing = things.find((t) => t.car === c); });

  const px = (p) => { const q = p.clone().project(camera), v = view(); return { x: ((q.x + 1) / 2) * v.w, y: ((1 - q.y) / 2) * v.h }; };
  const poke = (t) => { t.t0 = now; if (!still()) ACT[t.id]?.(t.at()); return { id: t.id, at: () => { const p = t.at(); return { ...px(p.setY(Math.max(y, p.y - 0.1) + (t.head ?? 0.3))), foot: px(t.at()).y }; } }; };
  const api = {
    /** the thing under a point of the canvas; a finger gets a wider circle */
    pick(x, z, finger) { const v = view(), unit = v.unit; let best = null, d0 = 1; for (const t of things) { const p = px(t.at()), r = Math.max(t.r * unit, finger ? 23 : 14), d = Math.hypot(p.x - x, p.y - z) / r + (t.low ? 0.45 : 0) + (t.wide ? 0.25 : 0); if (d < (t.low ? 1.45 : t.wide ? 1.25 : 1) && d - (t.low ? 0.45 : 0) < 1 && d < d0 + (t.low ? 0.45 : 0.25)) { if (!best || d < best[1]) best = [t, d]; } } return best?.[0] ?? null; },
    poke, hover(t) { if (hover === t) return false; hover = t; return true; },
    frame(clock, moving) {
      const dt = moving ? clamp(clock - last, 0, 0.2) : 0; last = clock; if (moving) now += dt; fu.uT.value = now + 40; fu.uH.value = view().px; if (moving) place(dt);
      // a hint: a ring under the thing at hand; when nobody touches anything one thing winks now and then
      if (moving && now > glintAt) { glintAt = now + 11 + rnd() * 6; const list = things.filter((t) => !['person', 'house', 'car'].includes(t.id)); glint = { t: list[Math.floor(rnd() * list.length)], at: now }; }
      const g = glint && now - glint.at < 1.6 ? glint : null, t = hover ?? g?.t; halo.visible = !!t; if (t) { const p = t.at(), q = hover ? 0.5 + 0.5 * Math.sin(now * 5) : (now - g.at) / 1.6, r = t.r * (t.wide ? 0.8 : 1) * 0.9 + 0.05; halo.position.set(p.x, t.id === 'cat' ? p.y - 0.05 : y + 0.035, p.z); halo.scale.setScalar(hover ? r * (1 + q * 0.1) : r * (0.6 + q * 0.8)); halo.material.opacity = hover ? 0.95 : 0.8 * (1 - q); }
    },
    join(f) { fx = f; },
    /** what happened in the game; returns a thing that may say something */
    event(name, color) {
      if (name === 'buy') { cheer = now; letGo(BS, phone ? 3 : 5, color); } else if (name === 'rent') scare = now; else if (name === 'floor') floorAt = now; else if (name === 'tow') towT = now; else if (name === 'end') { party = now + 14; scare = now; letGo(BS, NB - 4, color); }
      const id = { floor: 'crane', tow: 'tow', end: 'clock' }[name]; return id && { ...poke(things.find((t) => t.id === id)), id: { floor: 'floor', tow: 'towJob', end: 'end' }[name] };
    },
    things: () => things.map((t) => ({ id: t.id, ...px(t.at()) })), poles: () => now,
  };
  now = 12; for (let q = 0; q < 200; q++) T.step(0.05); place(0.016); return api;
}
