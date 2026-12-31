// The base of every piece: a rig (one mesh, one draw call, rigid parts on bones), the legs, the way along the board and the clock of gestures.
// A piece looks along +z of its own frame and stands on y = 0. Rules live elsewhere: it is told where to go and what has happened.
import { Bone, Color, Group, MeshLambertMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Float32BufferAttribute, Vector3 } from 'three';
import { Kit } from '../brands/brands.js';

export const PI = Math.PI, TAU = PI * 2, V = (x, y, z) => new Vector3(x, y, z);
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
/** 1 in the middle of [a, b], soft edges of `e` seconds. */
export const span = (t, a, b, e = 0.14) => smooth((t - a) / e) * smooth((b - t) / e);
/** A jump that starts at `a` and lasts `d`: height 0..1..0. */
export const leap = (t, a, d) => { const k = (t - a) / d; return k > 0 && k < 1 ? 4 * k * (1 - k) : 0; };
export const INK = '#2b3440', WHITE = '#fffaf0', SKIN = '#f0c39a', GOLD = '#e6b64c', RED = '#dc4334', LIT = '#ffd98a';

// ---- shapes that the kit of the buildings does not have
/** An ellipsoid; `from`..`to` cut it along the height (0 is the bottom, 1 the top). */
export const ball = (k, rx, ry, rz, c, x = 0, y = 0, z = 0, n = 12, m = 8, from = 0, to = 1) => k.l(Array.from({ length: m + 1 }, (_, i) => { const a = mix(from, to, i / m) * PI, r = Math.sin(a); return [r < 1e-6 ? 0 : r, -Math.cos(a) * ry]; }), c, x, y, z, n, true, rx, rz);
/** A patch that lies on an ellipsoid: `a` goes round from the face (+z), `lo(a)`..`hi(a)` are heights as angles. */
export const skin = (k, [rx, ry, rz], a0, a1, lo, hi, c, y = 0, n = 10, m = 3) => {
  const at = (i, j) => { const a = mix(a0, a1, i / n), e = mix(lo(a, i / n), hi(a, i / n), j / m); return V(Math.sin(a) * Math.cos(e) * rx, y + Math.sin(e) * ry, Math.cos(a) * Math.cos(e) * rz); };
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], h = q[0].clone().add(q[2]); h.y -= 2 * y; k.face([q[0], q[1], q[2]], c, h).face([q[0], q[2], q[3]], c, h); }
  return k;
};
/** A bar between any two points. */
export const rod = (k, a, b, r, c, n = 6, t = 1) => { const d = V(...b).sub(V(...a)), l = d.length(); return k.in(...a, (q) => q.c(r, l, c, 0, 0, 0, t, n), { ry: Math.atan2(d.x, d.z), rx: Math.acos(clamp(d.y / l, -1, 1)) }); };
/** Digits of bars, `h` high, seen from the front, centred. */
export const digits = (k, text, h, c, x, y, z) => { const w = h * 0.55, t = h * 0.17, S = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 7: 'abc' }; [...text].forEach((ch, i) => { const u = x + (i - (text.length - 1) / 2) * (w + t * 1.1); for (const s of S[ch]) { const [px, py, pw, ph] = { a: [0, h - t, w, t], d: [0, 0, w, t], g: [0, h / 2 - t / 2, w, t], b: [w / 2 - t / 2, h / 2, t, h / 2], c: [w / 2 - t / 2, 0, t, h / 2], e: [-w / 2 + t / 2, 0, t, h / 2], f: [-w / 2 + t / 2, h / 2, t, h / 2] }[s]; k.b(pw, ph, 0.004, c, u + px, y + py, z); } }); return k; };
export const HEART = [[0, -0.5], [0.46, 0], [0.5, 0.24], [0.36, 0.42], [0.14, 0.4], [0, 0.22], [-0.14, 0.4], [-0.36, 0.42], [-0.5, 0.24], [-0.46, 0]];
export const heart = (k, s, c, x, y, z, d = 0.01) => k.e(HEART.map(([a, b]) => [a * s, b * s]), d, c, x, y, z);

// ---- the rig
export const material = new MeshLambertMaterial({ vertexColors: true });
export class Rig {
  k = new Kit(); list = []; B = {};
  /** `fill(kit)` draws the part around the joint; `at` is the joint from the joint of `parent`; `s: 0` hides the part at rest. */
  bone(name, parent, at, fill, { s = 1 } = {}) {
    const up = this.list.find((e) => e.name === parent), world = V(...at).add(up?.world ?? V(0, 0, 0)), b = new Bone(), from = this.k.pos.length / 3; b.name = name; b.rotation.order = 'YXZ';
    if (fill) this.k.in(world.x, world.y, world.z, (k) => fill(k)); up?.bone.add(b); this.B[name] = b; this.list.push({ name, bone: b, world, rest: V(...at), s, from, to: this.k.pos.length / 3 }); return this;
  }
  build() {
    const skinIndex = new Uint16Array((this.k.pos.length / 3) * 4), weight = new Float32Array(skinIndex.length); this.list.forEach((e, i) => { e.bone.position.copy(e.rest); for (let v = e.from; v < e.to; v++) { skinIndex[v * 4] = i; weight[v * 4] = 1; } });
    const g = this.k.merge(); g.deleteAttribute('uv'); g.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndex, 4)); g.setAttribute('skinWeight', new Float32BufferAttribute(weight, 4));
    const m = new SkinnedMesh(g, material); m.add(this.list[0].bone); m.updateMatrixWorld(true); m.bind(new Skeleton(this.list.map((e) => e.bone))); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m;
  }
  rest() { for (const e of this.list) { e.bone.position.copy(e.rest); e.bone.rotation.set(0, 0, 0); e.bone.scale.setScalar(e.s || 1e-4); } }
}
export const show = (b, on) => b.scale.setScalar(on > 0.001 ? on : 1e-4);

// ---- legs: a foot on the ground moves back exactly as fast as the body goes forward, so it never slides
/** How long a foot stays down and how far it carries, by speed. `g` is { stance: [slow, fast], duty: [slow, fast], fast }. */
export const gait = (g, v) => { const u = smooth(v / g.fast), stance = mix(...g.stance, u), duty = mix(...g.duty, u); return { u, stance, duty, stride: stance / duty }; };
/** Where a foot is at `phase` 0..1 of its own step: z along the way, y over the ground, pitch of the sole, down or not. */
export const foot = (phase, { stance, duty, u }, lift = [0.03, 0.09]) => {
  const p = phase - Math.floor(phase); if (p < duty) return { z: stance * (0.5 - p / duty), y: 0, pitch: p / duty > 0.8 ? (p / duty - 0.8) * 1.6 * u : 0, down: true };
  const q = (p - duty) / (1 - duty), e = q - Math.sin(TAU * q) / (TAU * 1.6); return { z: stance * (e - 0.5), y: Math.sin(PI * q) * mix(...lift, u), pitch: Math.sin(PI * q) * 0.9 * u * (q < 0.6 ? 1 : 0.2), down: false };
};
/** Two bars from the hip to a foot at (y, z) of the frame that holds the hip; the knee looks forward. */
export const reach = (B, s, L, y, z, pitch = 0) => {
  const h = B['leg' + s], dy = Math.max(0.01, h.position.y - y - L.foot), dz = z - h.position.z, d = clamp(Math.hypot(dy, dz), Math.abs(L.a - L.b) + 0.004, (L.a + L.b) * 0.999), base = -Math.atan2(dz, dy);
  const A = Math.acos(clamp((L.a ** 2 + d * d - L.b ** 2) / (2 * L.a * d), -1, 1)), C = Math.acos(clamp((L.a ** 2 + L.b ** 2 - d * d) / (2 * L.a * L.b), -1, 1)); h.rotation.x = base - A; B['shin' + s].rotation.x = PI - C; B['foot' + s].rotation.x = pitch - h.rotation.x - B['shin' + s].rotation.x;
};

// ---- the way: a line through points with round corners, measured by length
export function way(points, radius = 0.3) {
  const P = points.filter((p, i) => !i || Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) > 1e-3), out = [P[0].clone()], mark = [0];
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], c = P[i + 1]; if (!c) { out.push(b.clone()); mark.push(out.length - 1); break; }
    const u = b.clone().sub(a).setY(0), w = c.clone().sub(b).setY(0), lu = u.length(), lw = w.length(); u.normalize(); w.normalize(); const turn = Math.acos(clamp(u.dot(w), -1, 1)); if (turn < 0.03) { out.push(b.clone()); mark.push(out.length - 1); continue; }
    const r = Math.min(radius, lu * 0.48, lw * 0.48), s = b.clone().addScaledVector(u, -r), e = b.clone().addScaledVector(w, r), n = Math.max(6, Math.ceil(turn * 10));
    for (let q = 0; q <= n; q++) { const t = q / n; out.push(V((1 - t) ** 2 * s.x + 2 * t * (1 - t) * b.x + t * t * e.x, 0, (1 - t) ** 2 * s.z + 2 * t * (1 - t) * b.z + t * t * e.z)); if (q === n >> 1) mark.push(out.length - 1); }
  }
  const at = [0]; for (let i = 1; i < out.length; i++) at.push(at[i - 1] + Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z));
  let k = 1; const L = at.at(-1);
  return { length: L, marks: mark.map((i) => at[i]), at(s, p) { s = clamp(s, 0, L); if (s < at[k - 1]) k = 1; while (k < out.length - 1 && at[k] < s) k++; const t = (s - at[k - 1]) / Math.max(1e-6, at[k] - at[k - 1]), a = out[k - 1], b = out[k]; p.set(mix(a.x, b.x, t), 0, mix(a.z, b.z, t)); return Math.atan2(b.x - a.x, b.z - a.z); } };
}
const near = (d) => Math.atan2(Math.sin(d), Math.cos(d)); // the shorter way round

const STAND = 0.05;
export const TIMES = { buy: 2.1, pay: 2.3, win: 3.6, start: 0.24 };
export class Piece {
  /** `def` is one of the heroes: { speed, radius, hop, face, build(rig, color), pose(piece, B, s) }. */
  constructor(kind, def, color, { reduced = () => false, puffs = null, phone = false } = {}) {
    Object.assign(this, { kind, def, color, reduced, puffs, phone, size: def.size ?? 1 }); this.plate = 0.93 / this.size; const rig = this.rig = new Rig(); this.shade = '#' + new Color(color).lerp(new Color('#000000'), 0.28).getHexString(); this.tint = '#' + new Color(color).lerp(new Color('#ffffff'), 0.35).getHexString();
    rig.bone('ground', null, [0, 0, 0]);
    if (!def.bare) rig.bone('plateW', 'ground', [0, 0, 0], (k) => { k.ao = false; k.l([[0.305, 0], [0.31, 0.012], [0.295, 0.02], [0, 0.02]], '#ffffff', 0, 0, 0, 32); }).bone('plateY', 'ground', [0, 0, 0], (k) => k.l([[0.36, 0], [0.365, 0.014], [0.345, 0.022], [0, 0.022]], '#ffce2e', 0, 0, 0, 32), { s: 0 }).bone('stand', 'ground', [0, 0, 0], (k) => { k.l([[0.255, 0.018], [0.26, 0.04], [0.246, STAND], [0, STAND]], [color, this.tint, color], 0, 0, 0, 32); k.ao = true; });
    rig.bone('root', 'ground', [0, 0, 0]); def.build(rig, color, this); this.mesh = rig.build(); this.B = rig.B; this.object = new Group(); this.object.add(this.mesh);
    Object.assign(this, { yaw: 0, yawTo: 0, spin: 0, stand: 1, t: Math.random() * 20, seed: Math.random() * 9, v: 0, acc: 0, turnRate: 0, dist: 0, phase: 0, run: null, act: null, still: null, carry: 0, carried: null, onMove: null, sq: 0, vsq: 0, lean: 0, vlean: 0, nod: 0, vnod: 0, turn: false, fired: 0, jumpY: 0, memo: {} });
    this.update(0);
  }
  get busy() { return !!(this.run || this.act || this.carried || this.stand < 0.99 || Math.abs(this.sq) > 0.01 || Math.abs(this.nod) > 0.01 || Math.abs(near(this.yawTo - this.yaw)) > 0.02); }
  setTurn(on) { this.turn = on; if (this.reduced()) this.update(0); }
  place(p, yaw = this.yawTo) { this.object.position.copy(p); this.yaw = this.yawTo = yaw; this.update(0); }
  /** Where to look when standing: the yaw of the way, turned to the viewer by the hero's own share. */
  resting(yaw) { const f = this.def.face ?? 0; return yaw + near(0.12 - yaw) * f; }
  /** Goes through `points` (the first is where it stands); `onMark(n)` is called at each. `pace` makes it faster. */
  move(points, { pace = 1, onMark = null, y = null, yaw = null, keep = false } = {}) {
    this.finish(true); const w = way(points, this.def.radius ?? 0.3); if (w.length < 0.02) return Promise.resolve(); if (y !== null) this.object.position.y = y;
    return new Promise((done) => { this.run = { w, s: 0, wait: this.reduced() ? 0 : keep ? 0 : TIMES.start / Math.max(1, pace * 0.8), pace, onMark, next: 1, done, hop: null, yaw, keep, plain: this.reduced() }; });
  }
  /** buy, pay, win. The promise is kept when the gesture has ended; `win` goes on until something else is asked with `loop`. */
  play(name, { loop = false } = {}) { this.stop(); return new Promise((done) => { this.act = { name, t: 0, loop, done, still: this.reduced() }; this.fired = 0; }); }
  stop() { const a = this.act; this.act = null; a?.done(); }
  /** The end at once: used when the scene skips what is moving. */
  finish(soft = false) { this.stop(); const r = this.run; if (r) { const y = r.w.at(r.w.length, this.object.position); this.object.position.y = this.floor; this.yaw = this.yawTo = this.resting(r.yaw ?? y); this.run = null; this.v = 0; this.stand = 1; r.done(); } if (!soft) { this.sq = this.vsq = this.nod = this.vnod = this.lean = this.vlean = 0; this.yaw = this.yawTo; this.stand = this.carried ? 0 : 1; this.update(0); } }
  floor = 0;
  emit(type, at, o) { if (!this.puffs || this.reduced()) return; const s = this.object.scale.x, y = this.yaw + this.spin, p = this.object.position; this.puffs.put(type, V(p.x + (Math.cos(y) * at[0] + Math.sin(y) * at[2]) * s, p.y + at[1] * s, p.z + (-Math.sin(y) * at[0] + Math.cos(y) * at[2]) * s), { floor: this.floor, yaw: y, ...o, size: (o.size ?? 0.05) * s, v: (o.v ?? 1) * Math.sqrt(s) }); }
  /** True once when the gesture passes the second `at`; the marks of one gesture are asked in one order. */
  hit(n, at) { const bit = 1 << n; if (this.act && !(this.fired & bit) && this.act.t >= at) { this.fired |= bit; return true; } return false; }

  update(dt) {
    dt = Math.min(dt, 0.1); const { B, rig, def, object: o } = this; this.t += dt; const r = this.run, before = this.v; let hop = -1;
    if (r?.plain) { r.s += dt * Math.max(3, r.w.length / 0.55); const y = r.w.at(r.s, o.position.clone().setY(0)); const p = V(0, 0, 0); r.w.at(r.s, p); o.position.x = p.x; o.position.z = p.z; while (r.next < r.w.marks.length && r.s >= r.w.marks[r.next] - 1e-4) { const n = r.next++; r.onMark?.(n); } if (r.s >= r.w.length) { this.yaw = this.yawTo = this.resting(r.yaw ?? y); this.run = null; r.done(); } }
    else if (r) {
      if (r.wait > 0) { r.wait -= dt; this.crouch = smooth(1 - r.wait / TIMES.start); this.yawTo = r.w.at(0.02, V(0, 0, 0)); } else {
        this.crouch = 0; const L = r.w.length, top = def.speed * r.pace * (L < 1.6 ? 0.72 : 1), acc = def.acc ?? 9, brake = def.brake ?? 9, hopL = def.hop && !r.keep ? Math.min(def.hop.length, L * 0.45) : 0, old = V(o.position.x, 0, o.position.z);
        if (hopL && !r.hop && L - r.s <= hopL) { r.hop = { t: 0, s0: r.s, time: def.hop.time / Math.sqrt(r.pace) }; this.dist0 = this.dist; }
        if (r.hop) { r.hop.t = Math.min(1, r.hop.t + dt / r.hop.time); hop = r.hop.t; r.s = mix(r.hop.s0, L, hop); this.v = (L - r.hop.s0) / r.hop.time; } else { this.v = Math.min(top, this.v + acc * r.pace * dt, hopL ? Math.max(1.6, Math.sqrt(3 + 2 * brake * Math.max(0, L - hopL - r.s))) : Math.sqrt(2 * brake * Math.max(0, L - r.s)) + 0.06); const go = Math.min(this.v * dt, L - r.s); r.s += go; this.dist += go / o.scale.x; }
        const p = V(0, 0, 0), y = r.w.at(r.s, p); o.position.x = p.x; o.position.z = p.z; this.yawTo = y; while (r.next < r.w.marks.length && r.s >= r.w.marks[r.next] - 1e-4) { const n = r.next++; r.onMark?.(n); }
        if (r.s >= L - 1e-4 && (!r.hop || hop >= 1)) { this.run = null; this.v = 0; this.yawTo = r.keep ? y : this.resting(r.yaw ?? y); if (r.hop) { this.vsq -= def.hop.hit ?? 5; hop = -1; this.landed = this.t; this.emit('puff', [0, 0.02, 0], { n: 9, color: '#ffffff', size: 0.055, v: 1.1, ring: true, life: 0.42 }); } else if (!def.bare) this.vsq -= 1.2; def.arrive?.(this); r.done(); }
      }
    } else { this.v = 0; this.crouch = 0; }
    // the plate: it stays while the hero steps off, shrinks, and jumps out again under them when they arrive
    const wantStand = this.carried || (r && !r.plain && r.wait <= 0 && !(r.hop && hop > 0.45) && !(!def.hop && r.w.length - r.s < 0.05)) ? 0 : 1; this.stand = dt ? clamp(this.stand + (wantStand ? dt / 0.16 : -dt / 0.12)) : wantStand;
    // springs: squash, lean, nod
    this.acc = dt ? mix(this.acc, clamp((this.v - before) / dt, -16, 16), Math.min(1, dt * 18)) : 0; const quiet = this.reduced(), d = near(this.yawTo - this.yaw), rate = r && !r.plain ? def.turnRate ?? 18 : 8, step = dt ? d * (1 - Math.exp(-rate * dt)) : d; this.yaw += quiet ? d : step; this.turnRate = dt ? mix(this.turnRate, clamp(step / dt, -9, 9), Math.min(1, dt * 14)) : 0;
    for (let q = 0; q < 4 && dt; q++) { const h = dt / 4; this.vsq += (-260 * this.sq - 15 * this.vsq) * h; this.sq += this.vsq * h; this.vlean += (-190 * (this.lean - clamp(this.turnRate * Math.min(this.v, 4) * 0.022, -0.32, 0.32)) - 15 * this.vlean) * h; this.lean += this.vlean * h; this.vnod += (-(def.nodK ?? 170) * (this.nod - clamp(this.acc * (def.nodBy ?? 0.012), -0.2, 0.2)) - (def.nodD ?? 11) * this.vnod) * h; this.nod += this.vnod * h; } if (quiet) this.sq = this.lean = this.nod = this.vsq = this.vlean = this.vnod = 0;
    this.carry = quiet ? (this.carried ? 1 : 0) : clamp(this.carry + (this.carried ? dt : -dt) / 0.2);
    // what the pose is told
    const a = this.act, w = { buy: 0, pay: 0, win: 0 }; let g = 0; this.spin = 0; if (a) { const T = TIMES[a.name]; if (!a.still) a.t += dt; g = a.still ? def.stillAt?.[a.name] ?? T * 0.42 : a.t; w[a.name] = a.still ? 1 : a.loop ? smooth(a.t / 0.18) : span(a.t, 0, T, 0.22); if (a.still) { a.hold = (a.hold ?? 0) + dt; } if (a.still ? !a.loop && a.hold > 0.9 : !a.loop && a.t >= T) { this.act = null; a.done(); } }
    rig.rest(); const up = smooth(this.stand), pop = this.stand < 1 && wantStand ? 1 + Math.sin(this.stand * PI) * 0.18 : 1;
    if (B.stand) { const f = up * pop * this.plate; show(B.stand, f); show(B.plateW, this.turn ? 0 : f); show(B.plateY, this.turn ? f * (quiet || !this.idle ? 1 : 1 + Math.sin(this.t * 4) * 0.02) : 0); }
    const y = hop >= 0 ? 4 * hop * (1 - hop) * def.hop.high : 0, root = B.root; root.position.y = up * STAND * this.plate * (def.bare ? 0 : 1) + y; root.rotation.y = this.yaw;
    const s = { t: this.t, idle: quiet ? 0 : 1, dt, v: this.v / o.scale.x, u: clamp(this.v / o.scale.x / def.speed), hop, crouch: quiet ? 0 : this.crouch ?? 0, g, w, sq: clamp(this.sq, -0.36, 0.3), lean: this.lean, nod: this.nod, carry: this.carry, moving: !!r && !r.plain && r.wait <= 0, since: this.t - (this.landed ?? -9), ground: up * STAND * this.plate + y };
    if (def.gait) { const v = this.v / o.scale.x, q = this.steps = gait(def.gait, v); if (s.moving && hop < 0) this.phase += (v * dt) / q.stride; else if (hop < 0) this.phase = def.gait.from ?? 0; }
    def.pose(this, B, s); root.rotation.y += this.spin; this.idle = s.idle;
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.skeleton.dispose(); this.object.removeFromParent(); }
}
export const near0 = near;
