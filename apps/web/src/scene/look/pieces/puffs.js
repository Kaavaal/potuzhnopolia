// Small solid particles for all pieces: dust, drops, confetti, hearts, coins, popcorn. One instanced mesh per shape, hidden while it is empty.
import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Euler, ExtrudeGeometry, IcosahedronGeometry, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Shape, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HEART } from './rig.js';

const R = (a, b) => a + Math.random() * (b - a);
const heartGeo = () => { const s = new Shape(); HEART.forEach(([x, y], i) => s[i ? 'lineTo' : 'moveTo'](x * 1.9, y * 1.9)); return new ExtrudeGeometry(s, { depth: 0.4, bevelEnabled: false }).translate(0, 0, -0.2); };
const popGeo = () => mergeGeometries([[0, 0, 0, 0.62], [0.55, 0.2, 0.1, 0.5], [-0.45, 0.3, 0.2, 0.52], [0.05, 0.55, -0.3, 0.5], [0, 0.1, 0.55, 0.46]].map(([x, y, z, r]) => new IcosahedronGeometry(r, 1).translate(x, y, z)));
const SHAPES = { puff: () => new IcosahedronGeometry(1, 1), drop: () => new SphereGeometry(1, 7, 6).scale(0.75, 1.2, 0.75), paper: () => new BoxGeometry(1.7, 0.12, 1), heart: heartGeo, coin: () => new CylinderGeometry(1, 1, 0.3, 12).rotateX(Math.PI / 2), pop: popGeo };
export function createPuffs(parent, { max = 90 } = {}) {
  const mat = new MeshLambertMaterial(), sets = {}, m = new Matrix4(), q = new Quaternion(), e = new Euler(), sc = new Vector3(), col = new Color();
  const set = (type) => sets[type] ??= (() => { const o = new InstancedMesh(SHAPES[type](), mat, max); o.count = 0; o.visible = false; o.frustumCulled = false; o.castShadow = false; o.setColorAt(0, col.set('#ffffff')); parent.add(o); return { o, list: [] }; })();
  const api = {
    /** n of them from the point `at`; `ring` runs along the ground, `dir` [side, up, forward] is a jet turned by `yaw`, else they fly up like a fountain. */
    put(type, at, { n = 6, color = '#ffffff', size = 0.05, v = 1, up = 1.6, g = 5, life = 0.7, ring = false, dir = null, wide = 0.25, floor = -9, yaw = 0, delay = 0, bounce = 0.35 } = {}) {
      const { list } = set(type), cs = [].concat(color);
      for (let i = 0; i < n && list.length < max; i++) {
        const a = (i / n) * 6.283 + R(-0.3, 0.3), p = at.clone(), w = ring ? new Vector3(Math.cos(a) * v, R(0.2, 0.5), Math.sin(a) * v) : dir ? new Vector3(dir[0] + R(-wide, wide), dir[1] + R(-wide, wide), dir[2] + R(-wide, wide)).multiplyScalar(v).applyAxisAngle(new Vector3(0, 1, 0), yaw) : new Vector3(Math.cos(a) * v * R(0.25, 1) * wide * 4, up * v * R(0.75, 1.1), Math.sin(a) * v * R(0.25, 1) * wide * 4);
        if (ring) p.add(new Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(size * 2.2)); list.push({ p, w, g: ring ? 0.4 : g, drag: ring ? 4.5 : type === 'paper' ? 2 : type === 'puff' || type === 'heart' ? 1.4 : 0.4, life: life * R(0.8, 1.15), t: -delay - (dir ? R(0, 0.05) : 0), size: size * R(0.75, 1.2), c: cs[i % cs.length], r: [R(0, 6), R(0, 6), R(0, 6)], spin: type === 'heart' ? 0 : R(-9, 9), floor: floor + size * 0.6, bounce, type });
      }
    },
    /** Moves them; true while there is something to draw. */
    update(dt) {
      let some = false;
      for (const type in sets) {
        const S = sets[type]; S.list = S.list.filter((d) => (d.t += dt) < d.life); let n = 0;
        for (const d of S.list) { if (d.t < 0) continue; const k = d.t / d.life; d.w.y -= d.g * dt; d.w.multiplyScalar(Math.exp(-d.drag * dt)); d.p.addScaledVector(d.w, dt); if (d.p.y < d.floor) { d.p.y = d.floor; d.w.y = Math.abs(d.w.y) * d.bounce; d.w.x *= 0.7; d.w.z *= 0.7; }
          const s = d.size * (type === 'puff' ? Math.sin(Math.PI * Math.min(1, 0.18 + k * 0.82)) * 1.15 : Math.min(1, k * 9) * (k > 0.75 ? (1 - k) * 4 : 1)); q.setFromEuler(d.spin ? e.set(d.r[0] + d.spin * d.t, d.r[1], d.r[2] + d.spin * d.t * 0.7) : e.set(-0.5, Math.sin(d.t * 5 + d.r[0]) * 0.5, 0)); S.o.setMatrixAt(n, m.compose(d.p, q, sc.setScalar(Math.max(1e-4, s)))); S.o.setColorAt(n, col.set(d.c)); n++; }
        S.o.count = n; S.o.visible = n > 0; if (n) { S.o.instanceMatrix.needsUpdate = true; S.o.instanceColor.needsUpdate = true; } some ||= S.list.length > 0;
      }
      return some;
    },
    clear() { for (const k in sets) { sets[k].list = []; sets[k].o.count = 0; sets[k].o.visible = false; } },
    dispose() { for (const k in sets) { sets[k].o.removeFromParent(); sets[k].o.geometry.dispose(); sets[k].o.dispose(); } mat.dispose(); },
  };
  return api;
}
