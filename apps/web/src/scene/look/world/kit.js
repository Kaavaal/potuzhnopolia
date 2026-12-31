// Building blocks of the worlds: the approved kit of the buildings plus soft blobs, wind, night light and fast copies.
import { BufferAttribute, BufferGeometry, Color, IcosahedronGeometry, Matrix4, Quaternion, Euler, Vector3 } from 'three';
import { Kit as BrandKit } from '../brands/brands.js';

export const PI = Math.PI, TAU = PI * 2, V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, step = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
export const random = (seed) => { let s = seed % 2147483647 || 7; const f = (a = 1, b) => { s = (s * 16807) % 2147483647; const k = s / 2147483647; return b === undefined ? k * a : a + (b - a) * k; }; f.pick = (l) => l[Math.floor(f() * l.length)]; return f; };
const h2 = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
/** Smooth noise 0..1. */
export const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return mix(mix(h2(i, j), h2(i + 1, j), u), mix(h2(i, j + 1), h2(i + 1, j + 1), u), v); };
export const fbm = (x, y, n = 4) => { let a = 0.5, s = 0, t = 0; for (let i = 0; i < n; i++) { s += a * noise(x, y); t += a; a *= 0.5; x = x * 2.03 + 17; y = y * 2.03 + 9; } return s / t; };

const ICO = [0, 1, 2, 3].map((d) => new IcosahedronGeometry(1, d).attributes.position.array), tmp = new Color(), tmp2 = new Color();

/** The kit of brands.js with `sway` (how much the wind moves a vertex) and `glow` (how much it shines in the evening). */
export class WKit extends BrandKit {
  fx = []; sway = 0; glow = 0; base = 0;
  vert(p, n, c, uv) { super.vert(p, n, c, uv); const y = this.pos[this.pos.length - 2]; this.fx.push(this.sway ? this.sway * Math.max(0, y - this.base) : 0, this.glow); }
  /** Everything built inside shines in the evening. */
  lit(f, g = 1) { const o = this.glow; this.glow = g; f(this); this.glow = o; return this; }
  wind(s, f) { const o = this.sway; this.sway = s; f(this); this.sway = o; return this; }
  /** A lumpy ball, darker below: crowns, bushes, rocks, clouds. */
  blob(r, c, x = 0, y = 0, z = 0, { d = 1, sx = 1, sy = 1, sz = 1, jag = 0.16, seed = 1, dark = 0.72, light = 1.1 } = {}) {
    const a = ICO[d], q = tmp.set(c).clone(), P = []; for (let i = 0; i < a.length; i += 3) { const k = 1 + (h2(Math.round(a[i] * 50) + seed * 3.1, Math.round(a[i + 1] * 50) + Math.round(a[i + 2] * 50) * 1.7) - 0.5) * 2 * jag; P.push(V(a[i] * k * r * sx, a[i + 1] * k * r * sy, a[i + 2] * k * r * sz)); }
    const ao = this.ao; this.ao = false;
    for (let i = 0; i < P.length; i += 3) { const n = V().subVectors(P[i + 1], P[i]).cross(V().subVectors(P[i + 2], P[i])).normalize(), m = (P[i].y + P[i + 1].y + P[i + 2].y) / (3 * r * sy), k = mix(dark, light, clamp(m * 0.5 + 0.5)) * (0.97 + 0.06 * h2(i, seed)), o = tmp2.copy(q).multiplyScalar(k); for (const j of [0, 1, 2]) this.vert(P[i + j].add(V(x, y, z)), n, o, [0, 0]); }
    this.ao = ao; return this;
  }
  /** A tube through points [x, y, z]; `r` may be a function of 0..1. */
  tube(pts, r, c, n = 6, cap = true) {
    const R = typeof r === 'function' ? r : () => r, q = new Color(c), P = pts.map((p) => (p.isVector3 ? p : V(...p))), rings = []; let up = V(0, 1, 0.01);
    P.forEach((p, i) => { const d = V().subVectors(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)]).normalize(); if (Math.abs(d.dot(up)) > 0.95) up = V(1, 0, 0.02); const a = V().crossVectors(d, up).normalize(), b = V().crossVectors(a, d).normalize(); up = b; rings.push(Array.from({ length: n + 1 }, (_, k) => { const t = (k / n) * TAU, m = a.clone().multiplyScalar(Math.cos(t)).add(b.clone().multiplyScalar(Math.sin(t))); return [p.clone().addScaledVector(m, R(i / (P.length - 1))), m]; })); });
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < n; k++) { const A = rings[i][k], B = rings[i][k + 1], C = rings[i + 1][k + 1], D = rings[i + 1][k]; for (const [p, m] of [A, B, C, A, C, D]) this.vert(p, m, q, [0, 0]); }
    if (cap) for (const [i, s] of [[0, -1], [rings.length - 1, 1]]) { const m = V().subVectors(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)]).normalize().multiplyScalar(s); for (let k = 0; k < n; k++) for (const p of s > 0 ? [P[i], rings[i][k][0], rings[i][k + 1][0]] : [P[i], rings[i][k + 1][0], rings[i][k][0]]) this.vert(p, m, q, [0, 0]); }
    return this;
  }
  /** The finished piece, ready for a mesh or for copies. */
  done() {
    const P = this.pos, N = this.nor; // every triangle looks where its normals look
    for (let i = 0; i < P.length; i += 9) { const ax = P[i + 3] - P[i], ay = P[i + 4] - P[i + 1], az = P[i + 5] - P[i + 2], bx = P[i + 6] - P[i], by = P[i + 7] - P[i + 1], bz = P[i + 8] - P[i + 2]; if ((ay * bz - az * by) * (N[i] + N[i + 3] + N[i + 6]) + (az * bx - ax * bz) * (N[i + 1] + N[i + 4] + N[i + 7]) + (ax * by - ay * bx) * (N[i + 2] + N[i + 5] + N[i + 8]) < 0) { for (const a of [P, N, this.col]) for (let j = 3; j < 6; j++) { const t = a[i + j]; a[i + j] = a[i + j + 3]; a[i + j + 3] = t; } const f = (i / 9) * 6; for (const j of [2, 3]) { const t = this.fx[f + j]; this.fx[f + j] = this.fx[f + j + 2]; this.fx[f + j + 2] = t; } } }
    const o = { n: this.pos.length / 3, pos: new Float32Array(this.pos), nor: new Float32Array(this.nor), col: new Float32Array(this.col), fx: new Float32Array(this.fx) }; this.pos = []; this.nor = []; this.col = []; this.fx = []; this.uv = []; return o; }
}
/** Grass and crops take light like the ground under them, so that a field is one bright mass. */
export const field = (p, k = 0.75) => { for (let i = 0; i < p.nor.length; i += 3) { const x = p.nor[i] * (1 - k), y = p.nor[i + 1] * (1 - k) + k, z = p.nor[i + 2] * (1 - k), l = Math.hypot(x, y, z); p.nor[i] = x / l; p.nor[i + 1] = y / l; p.nor[i + 2] = z / l; } return p; };
export const piece = (f) => { const k = new WKit(); f(k); return k.done(); };
export function geometry(p) { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(p.pos, 3)); g.setAttribute('normal', new BufferAttribute(p.nor, 3)); g.setAttribute('color', new BufferAttribute(p.col, 3)); g.setAttribute('aFx', new BufferAttribute(p.fx, 2)); return g; }

const m4 = new Matrix4(), qu = new Quaternion(), eu = new Euler(), po = V(), sc = V();
/** Thousands of copies of pieces in one mesh. */
export class Batch {
  constructor(n = 60000) { this.cap = n; this.n = 0; this.pos = new Float32Array(n * 3); this.nor = new Float32Array(n * 3); this.col = new Float32Array(n * 3); this.fx = new Float32Array(n * 2); }
  room(n) { if (this.n + n <= this.cap) return; this.cap = Math.max(this.cap * 2, this.n + n); for (const [k, s] of [['pos', 3], ['nor', 3], ['col', 3], ['fx', 2]]) { const a = new Float32Array(this.cap * s); a.set(this[k].subarray(0, this.n * s)); this[k] = a; } }
  /** `t` is a shade: one number or [r, g, b]. */
  add(p, x = 0, y = 0, z = 0, { ry = 0, rx = 0, rz = 0, s = 1, sy = s, t = 1 } = {}) {
    this.room(p.n); m4.compose(po.set(x, y, z), qu.setFromEuler(eu.set(rx, ry, rz, 'YXZ')), sc.set(s, sy, s)); const e = m4.elements, q = s / sy, [r, g, b] = Array.isArray(t) ? t : [t, t, t]; let i = this.n * 3, f = this.n * 2;
    for (let k = 0, w = 0; k < p.n * 3; k += 3, i += 3, w += 2, f += 2) {
      const X = p.pos[k], Y = p.pos[k + 1], Z = p.pos[k + 2]; this.pos[i] = e[0] * X + e[4] * Y + e[8] * Z + e[12]; this.pos[i + 1] = e[1] * X + e[5] * Y + e[9] * Z + e[13]; this.pos[i + 2] = e[2] * X + e[6] * Y + e[10] * Z + e[14];
      const A = p.nor[k] / s, B = (p.nor[k + 1] * q) / sy, C = p.nor[k + 2] / s; let nx = e[0] * A + e[4] * B + e[8] * C, ny = e[1] * A + e[5] * B + e[9] * C, nz = e[2] * A + e[6] * B + e[10] * C; const l = Math.hypot(nx, ny, nz) || 1; this.nor[i] = nx / l; this.nor[i + 1] = ny / l; this.nor[i + 2] = nz / l;
      this.col[i] = p.col[k] * r; this.col[i + 1] = p.col[k + 1] * g; this.col[i + 2] = p.col[k + 2] * b; this.fx[f] = p.fx[w] * s; this.fx[f + 1] = p.fx[w + 1];
    }
    this.n += p.n; return this;
  }
  done() { return geometry({ pos: this.pos.slice(0, this.n * 3), nor: this.nor.slice(0, this.n * 3), col: this.col.slice(0, this.n * 3), fx: this.fx.slice(0, this.n * 2) }); }
}

/** A closed road: a rectangle with round corners, `at(s)` by length. Runs along the front edge to the right. */
export function loop(hx, hz, r) {
  const a = 2 * (hx - r), b = 2 * (hz - r), c = (PI / 2) * r, len = 2 * (a + b) + 4 * c, legs = [[a, -hx + r, hz, 0], [c, hx - r, hz - r, 0], [b, hx, hz - r, PI / 2], [c, hx - r, -hz + r, PI / 2], [a, hx - r, -hz, PI], [c, -hx + r, -hz + r, PI], [b, -hx, -hz + r, -PI / 2], [c, -hx + r, hz - r, -PI / 2]];
  return { len, at(s) { s = ((s % len) + len) % len; let i = 0; while (s > legs[i][0]) s -= legs[i++][0]; const [l, x, z, y] = legs[i]; if (i % 2 === 0) return { x: x + Math.cos(y) * s, z: z - Math.sin(y) * s, ry: y }; const t = y + (s / l) * (PI / 2); return { x: x + Math.sin(t) * r, z: z + Math.cos(t) * r, ry: t }; } };
}
/** A way through points [x, z] with an even speed. */
export function way(pts, closed = false) {
  const n = pts.length, P = (i) => pts[closed ? ((i % n) + n) % n : clamp(i, 0, n - 1)], at = (u) => { const i = Math.floor(u), t = u - i, [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)], f = (k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3); return [f(0), f(1)]; };
  const N = (closed ? n : n - 1) * 24, tab = [0], p = [at(0)]; for (let i = 1; i <= N; i++) { p.push(at((i / 24) * 0.99999)); tab.push(tab[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); }
  const len = tab[N]; return { len, pts: p, at(s) { s = closed ? ((s % len) + len) % len : clamp(s, 0, len); let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tab[m] <= s) lo = m; else hi = m; } const k = (s - tab[lo]) / (tab[hi] - tab[lo] || 1), a = p[lo], b = p[hi]; return { x: mix(a[0], b[0], k), z: mix(a[1], b[1], k), ry: Math.atan2(-(b[1] - a[1]), b[0] - a[0]) }; } };
}
// asked about a million times while the land is built: flat numbers and one root at the end (Math.hypot on each part took 2 s)
const lines = new WeakMap();
export const toLine = (pts, x, z) => {
  let q = lines.get(pts); if (!q) { q = new Float64Array(pts.length * 5 - 5); for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], bx = pts[i][0] - ax, bz = pts[i][1] - az; q.set([ax, az, bx, bz, bx * bx + bz * bz], i * 5 - 5); } lines.set(pts, q); }
  let d = 1e18; for (let i = 0; i < q.length; i += 5) { const px = x - q[i], pz = z - q[i + 1], bx = q[i + 2], bz = q[i + 3]; let k = (px * bx + pz * bz) / q[i + 4]; k = k > 0 ? k < 1 ? k : 1 : 0; const ex = px - bx * k, ez = pz - bz * k, e = ex * ex + ez * ez; if (e < d) d = e; }
  return Math.sqrt(d);
};
/** Distance from a rectangle around the middle, negative inside. */
export const box = (x, z, hx, hz) => { const a = Math.abs(x) - hx, b = Math.abs(z) - hz; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0); };
