// The tow truck. The wheels turn by the way they have gone, the body stands on springs. A car is drawn along x and turned to +z.
import { Vector3 } from 'three';
import { ball, rod, digits, heart, leap, span, smooth, mix, clamp, show, PI, TAU, INK, WHITE, GOLD, RED, LIT } from './rig.js';

const P = (x, y, z) => new Vector3(x, y, z);
const R = 0.064, GLASS = '#7fb4c8', TYRE = '#252b33', SIL = '#cfd6da', BACK = '#e23b2c';
const along = (f) => (k) => k.in(0, 0, 0, (q) => f(q), { ry: -PI / 2 }); // x is forward, z is the right side
/** A soft long box: outline from the side [x, y], width w, edges cut by e. */
const shell = (k, pts, w, c, e = 0.02, top = 0.88) => { // the walls lean in above the waist line `top`
  const n = pts.length, mx = Math.max(...pts.map((p) => p[1])), wide = (y) => (w / 2) * mix(1, top, clamp((y - mx * 0.55) / (mx * 0.45))), cx = pts.reduce((a, p) => a + p[0], 0) / n, cy = pts.reduce((a, p) => a + p[1], 0) / n, inn = pts.map(([x, y]) => { const l = Math.hypot(x - cx, y - cy) || 1; return [x - ((x - cx) / l) * e, y - ((y - cy) / l) * e]; });
  for (const s of [-1, 1]) { for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = pts[i], b = pts[j], A = inn[i], B = inn[j], za = wide(a[1]), zb = wide(b[1]); k.face([P(a[0], a[1], s * (za - e)), P(b[0], b[1], s * (zb - e)), P(B[0], B[1], s * zb), P(A[0], A[1], s * za)], c, P((a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cy, s * 0.15)); k.face([P(A[0], A[1], s * za), P(B[0], B[1], s * zb), P(cx, cy, s * wide(cy))], c, P(0, 0, s)); } }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = pts[i], b = pts[j], za = wide(a[1]) - e, zb = wide(b[1]) - e, h = P((a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cy, 0); k.face([P(a[0], a[1], -za), P(b[0], b[1], -zb), P(b[0], b[1], zb), P(a[0], a[1], za)], c, h); } return k;
};
const wheel = (r, hub) => (k) => k.in(0, 0, 0, () => { k.in(0, -0.026, 0, () => k.l([[r * 0.86, 0], [r, 0.01], [r, 0.042], [r * 0.86, 0.052]], TYRE, 0, 0, 0, 16).l([[r * 0.62, -0.002], [r * 0.62, 0.054]], SIL, 0, 0, 0, 14)); for (const s of [-1, 1]) { k.in(0, 0, 0, () => k.c(r * 0.86, 0.001, TYRE, 0, 0.026, 0, 1, 16).c(r * 0.62, 0.003, SIL, 0, 0.026, 0, 1, 14).c(r * 0.22, 0.009, hub, 0, 0.026, 0, 1, 8), { rz: s > 0 ? 0 : PI }); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; k.in(Math.sin(a) * r * 0.38, s * 0.0285, Math.cos(a) * r * 0.38, () => k.b(0.013, 0.004, r * 0.34, INK, 0, -0.002, 0), { ry: a }); } } }, { rz: PI / 2 });
function chassis(rig, { front, back, half, r = R, hub = GOLD, extra = [] }) {
  for (const [n, z] of [['F', front], ['B', back], ...extra.map((z, i) => ['X' + i, z])]) for (const [s, x] of [['L', half], ['R', -half]]) { rig.bone('st' + n + s, 'root', [x, r, z]); rig.bone('w' + n + s, 'st' + n + s, [0, 0, 0], wheel(r, hub)); }
  rig.bone('car', 'root', [0, 0, 0]);
}
/** Blue lamps, two states each: dark and lit; they take turns. */
const lamps = (rig, list, on = '#58c8ff', off = '#1f4fc0', [w, h, d] = [0.05, 0.034, 0.042]) => list.forEach(([x, y, z], i) => { rig.bone('off' + i, 'car', [x, y, z], (k) => k.r(w, h, d, off, 0, 0, 0, 0.009)); rig.bone('on' + i, 'car', [x, y, z], (k) => { k.ao = false; k.r(w * 1.08, h * 1.12, d * 1.1, '#bfeeff', 0, 0, 0, 0.009); k.ao = true; }, { s: 0 }); rig.bone('ray' + i, 'car', [x, y + h / 2, z], (k) => { for (let q = 0; q < 6; q++) { const a = (q / 6) * TAU; rod(k, [Math.sin(a) * 0.042, Math.cos(a) * 0.036, 0], [Math.sin(a) * 0.068, Math.cos(a) * 0.06, 0], 0.0055, on, 4, 0.5); } }, { s: 0 }); });
const lights = (k, x, y, z, s = 1) => { for (const q of [-1, 1]) k.in(x, y, q * z, () => k.in(-0.006, 0, 0, () => k.c(0.024 * s, 0.013, SIL, 0, 0, 0, 1, 12).c(0.019 * s, 0.016, LIT, 0, 0, 0, 1, 12), { rz: -PI / 2 })); };
const grille = (k, x, y, w, h, c = INK) => { k.b(0.008, h, w, c, x, y, 0); for (let i = 1; i < 4; i++) k.b(0.011, h * 0.09, w * 0.94, SIL, x, y + (h * i) / 4 - h * 0.045, 0); };
const pane = (k, x0, x1, y0, y1, z, lean = 0, c = GLASS, tip = 0) => { for (const s of [-1, 1]) k.face([P(x0, y0, s * z), P(x1, y0, s * z), P(x1 - tip, y1, s * (z - lean)), P(x0, y1, s * (z - lean))], c, P(0, 0, s)); };

function pose(p, B, s, own) {
  const { t, w, g } = s, roll = p.dist / (own.r ?? R), c = B.car, base = own.base ?? 0.32, bend = clamp(Math.atan2(p.turnRate * base, Math.max(0.5, s.v)), -0.6, 0.6);
  let hopY = 0, spin = 0, wheelie = 0; const quiet = 1 - clamp(s.v * 3), hum = s.idle * (1 - w.pay);
  if (w.buy) { hopY = (leap(g, 0.1, 0.34) * 0.12 + leap(g, 0.52, 0.3) * 0.075) * w.buy; }
  if (w.win) { hopY = leap(g % 0.9, 0.05, 0.36) * 0.12 * w.win; p.spin = smooth((g % 1.8) / 0.9 - 1) * TAU * w.win; }
  const extra = own.move?.(p, B, s) ?? {}; hopY += extra.y ?? 0; wheelie += extra.wheelie ?? 0; spin = extra.roll ?? 0;
  for (const n of ['F', 'B', 'X0']) for (const q of ['L', 'R']) { const h = B['st' + n + q]; if (!h) continue; h.position.y += hopY * 0.86 + (n === 'F' ? wheelie * base : 0); if (n === 'F') h.rotation.y = bend + (extra.steer ?? 0); B['w' + n + q].rotation.x = roll + spin; }
  // the body on its springs: nods when it brakes, leans out of the corner, shivers with the engine
  c.position.y += hopY + s.sq * 0.09 + Math.sin(t * 38) * 0.0008 * hum * quiet + Math.sin(p.dist * 9) * 0.0035 * (1 - quiet) - w.pay * 0.022 - s.crouch * 0.012; c.rotation.x += -s.nod * 0.95 + s.crouch * 0.045 - wheelie + w.pay * 0.055 * (1 + 0.25 * Math.sin(g * 5)); c.rotation.z += s.lean * 0.62 + Math.sin(t * 1.3 + p.seed) * 0.004 * hum + (extra.tilt ?? 0); c.position.z += -s.crouch * 0.014;
  const flash = own.flash ? (s.moving || w.buy || w.win || s.carry > 0.5 ? 1 : 0) : 0, side = Math.floor(t * 7) % 2, idleOne = own.flash && !flash && s.idle && (t + p.seed) % 5 < 0.7; for (let i = 0; B['off' + i]; i++) { const lit = (flash || idleOne) && (s.idle ? side === i % 2 : i % 2 === 0) && !w.pay; show(B['on' + i], lit ? 1 : 0); show(B['off' + i], lit ? 0 : 1); show(B['ray' + i], lit && flash && s.idle ? 1 : 0); }
  // smoke when it starts and brakes, steam and a sigh when it pays
  if (s.moving) { const m = Math.floor(p.dist / 0.42); if (p.memo.m !== m && (s.v < 2.2 || Math.abs(p.turnRate) > 3)) p.emit('puff', [0, 0.025, own.back ?? -0.26], { n: 3, color: '#e9e2d2', size: 0.032, v: 0.5, dir: [0, 0.25, -0.6], wide: 0.35, g: -0.3, life: 0.4 }); p.memo.m = m; }
  if (w.pay && p.hit(0, 0.4)) p.emit('paper', [0.18, 0.28, 0.06], { n: 4, color: ['#8fc27a', '#cfe3b4'], size: 0.035, dir: [1, 0.9, 0], wide: 0.35, g: 1.6, life: 1.1 }); for (const [n, at] of [[1, 0.8], [2, 1.2], [3, 1.6]]) if (w.pay && p.hit(n, at)) p.emit('puff', [0, own.hood ?? 0.2, 0.24], { n: 3, color: '#dfe5e6', size: 0.045, up: 0.8, v: 0.7, g: -0.7, wide: 0.08, life: 0.8 });
  const paint = [p.color, p.color, '#ffffff', '#ffce2e']; if (w.buy && p.hit(7, 0.28)) p.emit('paper', [0, 0.45, 0], { n: 14, color: paint, size: 0.032, up: 2.2, g: 3, life: 1.1 }); if (w.win) { const n = Math.floor(g / 0.9); if (p.memo.win !== n) { p.memo.win = n; p.emit('paper', [0, 0.45, 0], { n: 12, color: paint, size: 0.032, up: 2.4, v: 1.1, g: 3, life: 1.2 }); } }
}
const base = { speed: 3.9, acc: 9, brake: 7.5, radius: 0.36, turnRate: 26, face: 0, tall: 0.42, nodBy: 0.0135, nodK: 150, nodD: 8, stillAt: { buy: 0.27, pay: 1, win: 0.23 }, arrive: (p) => { p.vnod -= 1.1; } };
const car = (o) => ({ ...base, ...o, pose: (p, B, s) => pose(p, B, s, o) });

/** The tow truck of the space "Евакуатор": not a piece, it comes for one. */
export const TOW = car({
  name: 'Евакуатор', bare: true, base: 0.44, speed: 5.2, acc: 8, brake: 9, radius: 0.42, back: -0.4, hood: 0.25,
  build(rig) {
    const sun = '#ffb81f', dk = '#3a4350'; chassis(rig, { front: 0.27, back: -0.24, half: 0.14, extra: [-0.38] });
    rig.bone('body', 'car', [0, 0, 0], along((k) => {
      k.r(0.84, 0.045, 0.22, dk, -0.03, 0.06, 0, 0.01); shell(k, [[0.13, 0.085], [0.42, 0.085], [0.43, 0.16], [0.41, 0.235], [0.345, 0.36], [0.13, 0.36]], 0.32, sun, 0.02, 0.92); k.face([P(0.413, 0.24, -0.128), P(0.413, 0.24, 0.128), P(0.35, 0.345, 0.118), P(0.35, 0.345, -0.118)].map((v) => v.add(P(0.006, 0.003, 0))), GLASS, P(1, 0.5, 0)); pane(k, 0.19, 0.36, 0.23, 0.33, 0.1625, 0.008, GLASS, 0.03); lights(k, 0.43, 0.14, 0.11, 1.05); grille(k, 0.43, 0.115, 0.13, 0.055); k.r(0.03, 0.04, 0.33, '#ffffff', 0.43, 0.055, 0, 0.008); for (let i = 0; i < 6; i++) k.b(0.0315, 0.0402, 0.028, i % 2 ? '#ffffff' : INK, 0.4305, 0.055, -0.14 + i * 0.056);
      k.r(0.58, 0.03, 0.31, sun, -0.185, 0.11, 0, 0.008).r(0.55, 0.008, 0.27, '#8c979d', -0.185, 0.14, 0, 0.002); for (const s of [-1, 1]) for (let i = 0; i < 8; i++) k.b(0.0705, 0.0305, 0.006, i % 2 ? sun : INK, -0.435 + i * 0.071, 0.1098, s * 0.155); k.r(0.045, 0.31, 0.2, dk, 0.105, 0.1, 0, 0.008).bar(0.105, 0.4, -0.1, 0.5, 0, 0.03, sun).b(0.006, 0.075, 0.006, INK, -0.095, 0.42, 0).arc(0.02, 0.006, SIL, -0.095, 0.405, 0, -PI, PI * 0.6, 8, 5);
    }));
    lamps(rig, [[0.07, 0.362, 0.23], [-0.07, 0.362, 0.23]], '#ffb02e', '#e8791a', [0.07, 0.036, 0.05]);
  }, flash: true,
});
/** Where a load stands on the truck, from its middle: up, back. */
export const BED = { up: 0.148, back: -0.2 };
