// The little street behind the building of an open card. The district's colour is in the sky and in the houses of the neighbours, so the card
// needs no coloured band; the building itself keeps the colours of its brand and is always the biggest thing in the picture.
import { AmbientLight, Color, HemisphereLight, Mesh, PerspectiveCamera, Scene, Vector3 } from 'three';
import { Kit } from './table-models.js';

const V = (x, y, z) => new Vector3(x, y, z), mix = (a, b, k) => new Color(a).lerp(new Color(b), k).getStyle();
/** a: the colour of the district; wide: width of the picture over its height; m: the building, standing on y = 0 around the middle */
export function cardStage({ a, wide, m, paint, sun }) {
  const sc = new Scene(), k = new Kit(), sky = mix(a, '#eef6f8', 0.72), wall = mix(a, '#f6ead6', 0.62), wall2 = mix(a, '#f6ead6', 0.76), roof = mix(a, '#6b5a50', 0.35), glass = mix(a, '#f7fbfb', 0.8), pave = '#e6d6b6'; sc.background = new Color(sky);
  m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox, w = Math.max(b.max.x, -b.min.x), back = b.min.z, front = b.max.z;
  // ground, a street in front with a kerb and a crossing, grass behind
  k.b(40, 0.02, 1.6, mix(a, '#b9d48e', 0.86), 0, -0.06, back - 0.8).b(40, 0.03, front - back + 0.75, pave, 0, -0.045, (front + back) / 2 + 0.05).b(40, 0.05, 0.05, '#c9b48c', 0, -0.07, front + 0.44).b(40, 0.02, 4, '#8f9ba1', 0, -0.085, front + 2.4);
  for (let q = -14; q < 15; q++) k.b(0.012, 0.032, front - back + 0.72, '#d9c7a2', q * 0.32 + 0.16, -0.045, (front + back) / 2 + 0.05).b(0.3, 0.004, 0.035, '#f4ecd8', q * 0.62, -0.064, front + 1.02);
  const house = (x, h, q) => { const z = back - 0.75 - (q % 2) * 0.12, u = 0.74, c = q % 2 ? wall : wall2; k.b(u, h, 0.6, c, x, -0.03, z); if (q % 3) k.g(u + 0.1, 0.3, 0.66, roof, x, h - 0.03, z).b(0.1, 0.2, 0.1, c, x + 0.2, h + 0.06, z); else k.b(u + 0.06, 0.07, 0.66, roof, x, h - 0.03, z); for (let y = 0.16; y < h - 0.16; y += 0.27) for (const o of [-0.22, 0, 0.22]) k.b(0.13, 0.16, 0.02, glass, x + o, y, z + 0.3); };
  const H = [0.95, 0.7, 1.2, 0.82, 1.05, 0.74]; for (let q = -6; q <= 6; q++) house(q * 0.82, H[(q + 12) % 6] * Math.min(1.1, 0.55 + b.max.y * 0.45), q + 12);
  const tree = (x, z, s) => k.c(0.035 * s, 0.3 * s, '#8a5f3f', x, -0.03, z, 0.8, 6).s(0.19 * s, '#6aa957', x, 0.36 * s, z).s(0.14 * s, '#83bd62', x + 0.07 * s, 0.5 * s, z - 0.03), lamp = (x, z) => k.c(0.03, 0.05, '#5b676c', x, -0.02, z, 1, 7).c(0.014, 0.72, '#5b676c', x, -0.02, z, 1, 6).s(0.055, '#ffe9a8', x, 0.72, z).c(0.07, 0.04, '#5b676c', x, 0.755, z, 0, 7);
  for (const s of [-1, 1]) { tree(s * (w + 0.3), back + 0.05, 1.05); tree(s * (w + 1.15), back - 0.05, 1.2); tree(s * (w + 2), back, 1); lamp(s * (w + 0.62), front + 0.26); lamp(s * (w + 1.9), front + 0.26); k.b(0.44, 0.03, 0.14, '#b98552', s * (w + 1.45), 0.1, front - 0.1).b(0.44, 0.1, 0.025, '#b98552', s * (w + 1.45), 0.15, front - 0.17).b(0.03, 0.12, 0.12, '#5b676c', s * (w + 1.29), -0.02, front - 0.1).b(0.03, 0.12, 0.12, '#5b676c', s * (w + 1.61), -0.02, front - 0.1); }
  for (const x of [-1, 1]) { k.b(0.7, 0.07, 0.24, '#c39a68', x * (w + 0.62), -0.02, front - 0.2).b(0.64, 0.08, 0.18, '#6b9a4d', x * (w + 0.62), -0.02, front - 0.2); for (let q = 0; q < 8; q++) k.s(0.045, ['#e2553f', '#f0b52f', '#fbf5e6', '#e07a9c'][q % 4], x * (w + 0.62) - 0.27 + q * 0.077, 0.09, front - 0.2 + (q % 2 ? 0.04 : -0.04)); }
  const car = (x, c) => { k.b(0.6, 0.15, 0.28, c, x, 0, front + 0.72).b(0.34, 0.13, 0.25, '#5d8292', x - 0.03, 0.15, front + 0.72).b(0.32, 0.03, 0.255, c, x - 0.03, 0.27, front + 0.72); for (const o of [-0.19, 0.19]) k.c(0.065, 0.3, '#2f3a3f', x + o, 0, front + 0.57, 1, 10, Math.PI / 2); }; car(-w - 0.75, mix(a, '#ffffff', 0.25)); car(w + 1.5, '#f3ead4');
  const set = new Mesh(k.merge(), paint); set.castShadow = set.receiveShadow = true; m.castShadow = m.receiveShadow = true;
  const s2 = sun.clone(); s2.position.set(-3.4, 5.4, 4.6); s2.shadow.mapSize.setScalar(1024); Object.assign(s2.shadow.camera, { left: -3.2, right: 3.2, top: 2.6, bottom: -2.6 }); s2.shadow.camera.updateProjectionMatrix();
  sc.add(m, set, s2, s2.target, new HemisphereLight('#eef8ff', '#d8c7a4', 1.3), new AmbientLight('#ffffff', 0.2));
  // the camera comes as near as the whole building allows: it takes 88 % of the height or 74 % of the width, whichever is reached first
  const cam = new PerspectiveCamera(24, wide, 0.3, 60), mid = V(0, b.max.y * 0.47, 0), dir = V(0, 0.42, 1).normalize(), pts = [b.min.x, b.max.x].flatMap((x) => [b.min.y, b.max.y].flatMap((y) => [b.min.z, b.max.z].map((z) => V(x, y, z))));
  let lo = 1.5, hi = 20; const at = (r, az) => { cam.position.copy(dir).applyAxisAngle(V(0, 1, 0), az).multiplyScalar(r).add(mid); cam.lookAt(mid); cam.updateMatrixWorld(); };
  let shift = 0; for (let n = 0; n < 18; n++) { const r = (lo + hi) / 2; at(r, 0); let x = 0, y0 = 9, y1 = -9; for (const p of pts) { const q = p.clone().project(cam); x = Math.max(x, Math.abs(q.x)); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); } if (x > 0.86 || y1 - y0 > 1.8) lo = r; else hi = r; shift = (y0 + y1) / 2; }
  mid.y += shift * hi * Math.tan((12 * Math.PI) / 180) * 0.9;
  return { sc, cam, sun: s2, set, aim: (az) => at(hi, az), dispose() { set.geometry.dispose(); m.geometry.dispose(); s2.shadow.map?.dispose(); } };
}
