// The kit for the town in the middle, boats and small cars. Pieces are merged with vertex colours into one draw call.
import { BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Euler, ExtrudeGeometry, Float32BufferAttribute, Matrix4, Quaternion, Shape, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const prism = (() => { const s = new Shape(); s.moveTo(-0.5, 0); s.lineTo(0.5, 0); s.lineTo(0, 1); s.closePath(); const e = new ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }); e.translate(0, 0, -0.5); return e; })();
const BOX = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), BALL = new SphereGeometry(1, 9, 7), cache = new Map();
const cyl = (t, n) => { const k = t + ':' + n; if (!cache.has(k)) cache.set(k, (t === 0 ? new ConeGeometry(1, 1, n) : new CylinderGeometry(t, 1, 1, n)).translate(0, 0.5, 0)); return cache.get(k); };

export class Kit {
  parts = []; at = new Matrix4(); tone = null; // tone: maps a model's own colours to the few tones of its district
  put(geo, c, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(sx, sy, sz)).premultiply(this.at)); g.computeVertexNormals();
    const col = new Color(this.tone ? this.tone(c) : c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.toArray(a, i * 3);
    g.setAttribute('color', new Float32BufferAttribute(a, 3)); this.parts.push(g); return this;
  }
  b(w, h, d, c, x = 0, y = 0, z = 0, ry = 0, rz = 0) { return this.put(BOX, c, x, y, z, w, h, d, 0, ry, rz); }
  g(w, h, d, c, x = 0, y = 0, z = 0, ry = 0) { return this.put(prism, c, x, y, z, w, h, d, 0, ry); }
  c(r, h, c, x = 0, y = 0, z = 0, top = 1, n = 10, rx = 0, rz = 0) { return this.put(cyl(top, n), c, x, y, z, r, h, r, rx, 0, rz); }
  s(r, c, x = 0, y = 0, z = 0, sy = 1, sx = 1) { return this.put(BALL, c, x, y, z, r * sx, r * sy, r); }
  // lying flat, as they are read from above: a ring (or its part, from +x towards the viewer) and any outline [x, z]
  t(R, r, c, x = 0, y = 0, z = 0, arc = Math.PI * 2, from = 0) { return this.put(new TorusGeometry(R, r, 6, 28, arc).rotateX(Math.PI / 2).rotateY(-from), c, x, y, z, 1, 1, 1); }
  f(pts, h, c, y = 0) { const s = new Shape(); pts.forEach(([x, z], i) => s[i ? 'lineTo' : 'moveTo'](x, z)); return this.put(new ExtrudeGeometry(s, { depth: h, bevelEnabled: false }).rotateX(Math.PI / 2), c, 0, y + h, 0, 1, 1, 1); }
  win(c, list, w = 0.07, h = 0.09) { list.forEach(([x, y, z]) => this.b(w, h, 0.015, c, x, y, z)); return this; }
  tree(x, z, s = 1, c = '#3f9d5a') { return this.c(0.02 * s, 0.12 * s, '#7b5233', x, 0, z, 1, 5).s(0.1 * s, c, x, 0.19 * s, z); }
  pine(x, z, s = 1, c = '#2c7a4b') { return this.c(0.02 * s, 0.08 * s, '#6b472c', x, 0, z, 1, 5).c(0.12 * s, 0.2 * s, c, x, 0.07 * s, z, 0, 7).c(0.09 * s, 0.18 * s, c, x, 0.2 * s, z, 0, 7); }
  merge() { const m = mergeGeometries(this.parts); this.parts = []; return m; }
}
