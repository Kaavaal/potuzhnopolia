// The board: 28 businesses, 8 models for the other 12 spaces (`PLACES`) and the data. A building is a function (k, o) => void that fills a Kit, the same
// way as in src/table-models.js; it faces the player (+z), stands on y = 0 and fits x ±0.48, z -0.42..0.39, y up to 0.83 (an upgrade adds up to 0.34). All pieces are vertex-coloured and
// merged, every sign lives in one canvas, so the whole ring is one mesh with one material: see `brandMaterial`.
import { BufferGeometry, CanvasTexture, Color, Euler, Float32BufferAttribute, Matrix3, Matrix4, MeshLambertMaterial, Quaternion, ShapeUtils, SRGBColorSpace, Vector2, Vector3 } from 'three';

// ---- data. `g` is the group, `price` is in hryvnias and gives the order from cheap to dear, `label` is what fits on a space (at most 11 letters a line)
export const GROUPS = ['Щодня', 'Кава і їжа', 'Краса і здоров’я', 'Продукти', 'Дім і ремонт', 'Техніка', 'Банки', 'Відпочинок'];
const street = (i, id, name, g, price, main, second, label = [name]) => ({ i, id, name, label, type: 'street', g, price, colors: [main, second] });
const other = (type, price) => (i, id, name, main, second, label = [name]) => ({ i, id, name, label, type, price, colors: [main, second] });
const ferry = other('ferry', 200e4), util = other('util', 150e4);
export const BRANDS = [
  street(1, 'kulynychi', 'Кулиничі', 0, 60e4, '#2f3c66', '#e9b9a6'), street(3, 'avrora', 'Аврора', 0, 80e4, '#ffc31f', '#e0322b'),
  street(6, 'aroma', 'Aroma Kava', 1, 100e4, '#ee6c1a', '#2b2422'), street(8, 'lviv', 'Львівські круасани', 1, 110e4, '#33383d', '#e2a24c', ['Львівські', 'круасани']), street(9, 'puzata', 'Пузата Хата', 1, 130e4, '#d9a441', '#c2452d'),
  street(11, 'prostor', 'PROSTOR', 2, 150e4, '#ea1290', '#ffffff'), street(13, 'podorozhnyk', 'Подорожник', 2, 150e4, '#12805c', '#8fd0a8'), street(14, 'eva', 'EVA', 2, 170e4, '#f58220', '#43b02a'),
  street(16, 'fora', 'Фора', 3, 190e4, '#0fae5c', '#ea4335'), street(18, 'silpo', 'Сільпо', 3, 190e4, '#ff8522', '#ffffff'), street(19, 'atb', 'АТБ', 3, 210e4, '#e8372c', '#ffffff'),
  street(21, 'budmen', 'Будмен', 4, 230e4, '#2fa36b', '#ffffff'), street(23, 'jysk', 'JYSK', 4, 230e4, '#243a86', '#ffffff'), street(24, 'epicentr', 'Епіцентр', 4, 250e4, '#1565c8', '#f28a1c'),
  street(26, 'foxtrot', 'Фокстрот', 5, 270e4, '#f0642c', '#ffffff'), street(27, 'comfy', 'Comfy', 5, 270e4, '#4bb52b', '#ff6a1f'), street(29, 'rozetka', 'Rozetka', 5, 290e4, '#00a650', '#ffd84a'),
  street(31, 'oschad', 'Ощадбанк', 6, 310e4, '#0d5540', '#e9c25a'), street(32, 'mono', 'monobank', 6, 320e4, '#24262e', '#ffffff'), street(34, 'privat', 'ПриватБанк', 6, 340e4, '#7ab51d', '#1c1c1c'),
  street(37, 'smartass', 'Smartass', 7, 380e4, '#1f1f1f', '#ff8142'), street(39, 'bukovel', 'Буковель', 7, 420e4, '#e2213c', '#ffffff'),
  ferry(5, 'ukrposhta', 'Укрпошта', '#ffc20e', '#3a3a3a'), ferry(15, 'nova', 'Нова пошта', '#e2231a', '#ffffff'), ferry(25, 'uz', 'Укрзалізниця', '#1f4f9e', '#ffd23f', ['Укр-', 'залізниця']), ferry(35, 'okko', 'ОККО', '#6fc21a', '#23483a'),
  util(12, 'kyivstar', 'Київстар', '#1ea0ff', '#ffffff'), util(28, 'yasno', 'YASNO', '#fbab18', '#3b3f45'),
];
/** The spaces that nobody buys: `i` lists every space with this model, `sum` is what the player gets or pays there. The four corners are wider: x ±0.48, z ±0.4, y up to 0.56. */
export const PLACES = [
  { i: [0], id: 'start', name: 'Старт', label: ['Старт'], type: 'start', sum: 200e4 }, { i: [2, 17, 33], id: 'cashback', name: 'Кешбек', label: ['Кешбек'], type: 'mail' }, { i: [4], id: 'komunalka', name: 'Комуналка', label: ['Комуналка'], type: 'tax', sum: -150e4 },
  { i: [7, 22, 36], id: 'notice', name: 'Сповіщення', label: ['Сповіщення'], type: 'bottle' }, { i: [10], id: 'pound', name: 'Штрафмайданчик', label: ['Штраф-', 'майданчик'], type: 'jail' }, { i: [20], id: 'parking', name: 'Парковка', label: ['Парковка'], type: 'rest' },
  { i: [30], id: 'tow', name: 'Евакуатор', label: ['Евакуатор'], type: 'gojail' }, { i: [38], id: 'subs', name: 'Забуті підписки', label: ['Підписки'], type: 'tax', sum: -100e4 },
];
const C = Object.fromEntries(BRANDS.map((b) => [b.id, b.colors]));

// ---- shared calm materials
const WALL = '#f7efdf', TRIM = '#fffaf0', STONE = '#d8ccb6', PAVE = '#e3d8c0', ROOF = '#a9a79f', SLATE = '#59636f', INK = '#2b3440', GLASS = '#6fa9bd', LIT = '#ffd98a', GLOW = '#ffc56b', WOOD = '#b98a5a', BARK = '#7d5638', KRAFT = '#d9ab72', LEAF = '#6cab54', PINE = '#3f7f55', ROAD = '#7b8087', IRON = '#8d979e', GOLD = '#e6b64c', NEON = '#ff7434', NEON_B = '#3f8cf5', RED = '#dc4334', SKIN = '#f0c39a';
const tint = (c) => (c === LIT || c === GLOW ? new Color(c).multiplyScalar(1.7) : c === NEON || c === NEON_B ? new Color(c).multiplyScalar(2.2) : new Color(c)); // lit glass glows, brighter than white paint in the same light
const PI = Math.PI, V = (x, y, z) => new Vector3(x, y, z);

// ---- signs: 32 cells of one canvas, 0 is plain white and serves every unlettered surface
const COLS = 4, ROWS = 8, CW = 256, CH = 64;
const SIGNS = [null];
const sign = (text, bg, fg, ratio, font = 'Oswald') => SIGNS.push({ text, bg, fg, ratio, font }) - 1;
const cellUV = (n) => { const x = n % COLS, y = Math.floor(n / COLS), e = 1.5; return [(x * CW + e) / (COLS * CW), 1 - ((y + 1) * CH - e) / (ROWS * CH), ((x + 1) * CW - e) / (COLS * CW), 1 - (y * CH + e) / (ROWS * CH)]; };
const WHITE = [0.5 * CW / (COLS * CW), 1 - 0.5 * CH / (ROWS * CH)];
/** Draws the signs. Load the two fonts first: `await document.fonts.load('700 40px Oswald', 'Аa')`, the same for Unbounded. */
export function signTexture() {
  const cv = document.createElement('canvas'); cv.width = COLS * CW; cv.height = ROWS * CH;
  const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  SIGNS.forEach((s, n) => {
    if (!s) return;
    const W = CH * s.ratio; // the cell is drawn in the proportions of the board, then squeezed into 4:1
    x.save(); x.beginPath(); x.rect((n % COLS) * CW, Math.floor(n / COLS) * CH, CW, CH); x.clip(); x.translate((n % COLS) * CW, Math.floor(n / COLS) * CH); x.scale(CW / W, 1); x.fillStyle = s.bg; x.fillRect(0, 0, W, CH);
    x.font = `${s.font === 'Oswald' ? 700 : 800} 100px ${s.font}, sans-serif`; const m = x.measureText(s.text), up = m.actualBoundingBoxAscent, down = m.actualBoundingBoxDescent, f = Math.min((W * 0.88) / m.width, (CH * 0.74) / (up + down));
    x.fillStyle = s.fg; x.translate(W / 2, CH / 2 + ((up - down) * f) / 2); x.scale(f, f); x.fillText(s.text, 0, 0); x.restore();
  });
  const t = new CanvasTexture(cv); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
}
export const brandMaterial = () => new MeshLambertMaterial({ vertexColors: true, map: signTexture() });

// ---- the kit
export class Kit {
  pos = []; nor = []; col = []; uv = []; m = new Matrix4(); nm = new Matrix3(); ao = true;
  /** Runs `f` in a moved and turned frame. */
  in(x, y, z, f, { ry = 0, rx = 0, rz = 0, s = 1 } = {}) {
    const m = this.m, nm = this.nm; this.m = m.clone().multiply(new Matrix4().compose(V(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'YXZ')), V(s, s, s))); this.nm = new Matrix3().getNormalMatrix(this.m);
    f(this); this.m = m; this.nm = nm; return this;
  }
  vert(p, n, c, uv) {
    const q = p.clone().applyMatrix4(this.m), d = n.clone().applyMatrix3(this.nm).normalize(), k = this.ao ? 0.84 + 0.16 * Math.min(1, Math.max(0, q.y) / 0.16) : 1; // the foot of everything is a little darker, it sits on the ground
    this.pos.push(q.x, q.y, q.z); this.nor.push(d.x, d.y, d.z); this.col.push(c.r * k, c.g * k, c.b * k); this.uv.push(uv[0], uv[1]);
  }
  /** A flat convex polygon that looks towards `hint`. */
  face(pts, c, hint, uvs) {
    const n = new Vector3().subVectors(pts[1], pts[0]).cross(new Vector3().subVectors(pts[2], pts[0])).normalize(), flip = n.dot(hint) < 0, q = tint(c); if (flip) n.negate();
    for (let i = 1; i < pts.length - 1; i++) for (const j of flip ? [0, i + 1, i] : [0, i, i + 1]) this.vert(pts[j], n, q, uvs ? uvs[j] : WHITE);
    return this;
  }
  hull(faces, c) { const o = V(0, 0, 0); let n = 0; faces.forEach((f) => f.forEach((p) => { o.add(p); n++; })); o.divideScalar(n); faces.forEach((f) => { const m = V(0, 0, 0); f.forEach((p) => m.add(p)); this.face(f, c, m.divideScalar(f.length).sub(o)); }); return this; }
  /** A plain box, y is its bottom. */
  b(w, h, d, c, x = 0, y = 0, z = 0) { return this.fr(w, d, h, w, d, c, x, y, z); }
  /** A box that gets narrower towards the top: mansard roofs, trays, cabins. */
  fr(w, d, h, w2, d2, c, x = 0, y = 0, z = 0, dx = 0, dz = 0) {
    const a = [[-1, -1], [1, -1], [1, 1], [-1, 1]], lo = a.map(([p, q]) => V(x + (p * w) / 2, y, z + (q * d) / 2)), hi = a.map(([p, q]) => V(x + dx + (p * w2) / 2, y + h, z + dz + (q * d2) / 2));
    return this.hull([lo, hi, ...a.map((_, i) => [lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]])], c);
  }
  /** A box with soft edges. */
  r(w, h, d, c, x = 0, y = 0, z = 0, e = 0.012) {
    const X = w / 2, Z = d / 2, P = (sx, sz, t) => (t === 0 ? V(x + sx * X, y + h - e, z + sz * (Z - e)) : t === 1 ? V(x + sx * (X - e), y + h, z + sz * (Z - e)) : V(x + sx * (X - e), y + h - e, z + sz * Z)), F = [];
    const D = (p) => p.clone().setY(y), S = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    F.push(S.map(([a, b]) => P(a, b, 1)));
    for (const s of [-1, 1]) { F.push([D(P(s, -1, 0)), D(P(s, 1, 0)), P(s, 1, 0), P(s, -1, 0)], [D(P(-1, s, 2)), D(P(1, s, 2)), P(1, s, 2), P(-1, s, 2)], [P(s, -1, 0), P(s, 1, 0), P(s, 1, 1), P(s, -1, 1)], [P(-1, s, 2), P(1, s, 2), P(1, s, 1), P(-1, s, 1)]); }
    for (const [a, b] of S) F.push([D(P(a, b, 0)), D(P(a, b, 2)), P(a, b, 2), P(a, b, 0)], [P(a, b, 0), P(a, b, 1), P(a, b, 2)]);
    F.push([V(x - X, y, z - Z), V(x + X, y, z - Z), V(x + X, y, z + Z), V(x - X, y, z + Z)]);
    return this.hull(F, c);
  }
  /** A turned shape: [[radius, y], ...] from the bottom up, smooth around. `c` may be a list, one colour per ring. */
  l(prof, c, x = 0, y = 0, z = 0, n = 10, soft = false, sx = 1, sz = 1) {
    const seg = prof.slice(1).map(([r, h], i) => { const [r0, h0] = prof[i], l = Math.hypot(h - h0, r - r0) || 1; return [(h - h0) / l, (r0 - r) / l]; });
    const at = (i, j) => { if (!soft) return seg[i]; const a = seg[Math.max(0, j - 1)], b = seg[Math.min(seg.length - 1, j)]; return [a[0] + b[0], a[1] + b[1]]; };
    seg.forEach((_, i) => { const q = tint(Array.isArray(c) ? c[i % c.length] : c); for (let k = 0; k < n; k++) {
      const v = (j, e) => { const a = ((k + e + 0.5) / n) * 2 * PI, [nr, ny] = at(i, j), [r, h] = prof[j]; return [V(x + Math.sin(a) * r * sx, y + h, z + Math.cos(a) * r * sz), V(Math.sin(a) * nr / sx, ny, Math.cos(a) * nr / sz)]; };
      const A = v(i, 0), B = v(i, 1), D = v(i + 1, 1), E = v(i + 1, 0);
      if (prof[i][0] > 1e-5) for (const [p, m] of [A, B, D]) this.vert(p, m, q, WHITE); if (prof[i + 1][0] > 1e-5) for (const [p, m] of [A, D, E]) this.vert(p, m, q, WHITE);
    } });
    return this;
  }
  /** A post or a drum with a lid, `t` is the top radius over the bottom one. */
  c(r, h, c, x = 0, y = 0, z = 0, t = 1, n = 8) { return this.l(t ? [[r, 0], [r * t, h], [0, h]] : [[r, 0], [0, h]], c, x, y, z, n); }
  s(r, c, x = 0, y = 0, z = 0, sy = 1, n = 8, m = 5) { return this.l(Array.from({ length: m + 1 }, (_, i) => [Math.sin((i / m) * PI) * r, -Math.cos((i / m) * PI) * r * sy]).map(([q, h]) => [Math.abs(q) < 1e-6 ? 0 : q, h]), c, x, y, z, n, true); }
  /** A bent tube in the plane of the front, from the angle a0 to a1. */
  arc(R, r, c, x, y, z, a0 = 0, a1 = 2 * PI, n = 12, m = 6) {
    const q = tint(c), at = (i, j) => { const a = a0 + ((a1 - a0) * i) / n, b = (j / m) * 2 * PI, u = Math.cos(b), d = V(u * Math.cos(a), u * Math.sin(a), Math.sin(b)); return [V(x + Math.cos(a) * R + d.x * r, y + Math.sin(a) * R + d.y * r, z + d.z * r), d]; };
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const A = at(i, j), B = at(i + 1, j), D = at(i + 1, j + 1), E = at(i, j + 1); for (const [p, d] of [A, B, D, A, D, E]) this.vert(p, d, q, WHITE); } return this;
  }
  /** A thin beam between two points of one front plane. */
  bar(x1, y1, x2, y2, z, t, c) { const l = Math.hypot(x2 - x1, y2 - y1); return this.in(x1, y1, z, (k) => k.b(l, t, t, c, l / 2, -t / 2, 0), { rz: Math.atan2(y2 - y1, x2 - x1) }); }
  /** An outline [x, y] seen from the front, `d` thick, centred on z. */
  e(pts, d, c, x = 0, y = 0, z = 0) {
    const p = pts.map(([a, b]) => new Vector2(a, b)); if (ShapeUtils.isClockWise(p)) p.reverse(); const at = (q, s) => V(x + q.x, y + q.y, z + (s * d) / 2);
    for (const t of ShapeUtils.triangulateShape(p, [])) for (const s of [1, -1]) this.face(t.map((i) => at(p[i], s)), c, V(0, 0, s));
    p.forEach((a, i) => { const b = p[(i + 1) % p.length]; this.face([at(a, -1), at(b, -1), at(b, 1), at(a, 1)], c, V(b.y - a.y, a.x - b.x, 0)); }); return this;
  }
  /** A gable roof, its ridge goes along x or, with `side`, towards the viewer. */
  g(w, h, d, c, x = 0, y = 0, z = 0, side = false) { return side ? this.e([[-w / 2, 0], [w / 2, 0], [0, h]], d, c, x, y, z) : this.in(x, y, z, (k) => k.e([[-d / 2, 0], [d / 2, 0], [0, h]], w, c), { ry: PI / 2 }); }
  /** A flat board on the front, for doors, posters, road marks (with `up`). */
  q(w, h, c, x, y, z, up = false) { const X = w / 2; return up ? this.face([V(x - X, y, z - h / 2), V(x + X, y, z - h / 2), V(x + X, y, z + h / 2), V(x - X, y, z + h / 2)], c, V(0, 1, 0)) : this.face([V(x - X, y, z), V(x + X, y, z), V(x + X, y + h, z), V(x - X, y + h, z)], c, V(0, 0, 1)); }
  /** A window with a real depth: a frame that stands out and glass behind it. y is its bottom, z the wall. */
  w(x, y, z, w, h, glass = LIT, frame = TRIM, t = 0.014, d = 0.016) {
    const R = (a, b, e) => [V(x - a, y + h / 2 - b, e), V(x + a, y + h / 2 - b, e), V(x + a, y + h / 2 + b, e), V(x - a, y + h / 2 + b, e)], X = w / 2, Y = h / 2, o = R(X + t, Y + t, z + d), i = R(X, Y, z + d), g = R(X, Y, z + 0.001), w0 = R(X + t, Y + t, z), dark = '#' + new Color(frame).multiplyScalar(0.55).getHexString();
    this.face(g, glass, V(0, 0, 1));
    for (let s = 0; s < 4; s++) { const e = (s + 1) % 4, out = [V(0, -1, 0), V(1, 0, 0), V(0, 1, 0), V(-1, 0, 0)][s]; this.face([o[s], o[e], i[e], i[s]], frame, V(0, 0, 1)).face([i[s], i[e], g[e], g[s]], dark, out.clone().negate()); if (s && w > 0.06) this.face([o[s], o[e], w0[e], w0[s]], frame, out); }
    return this;
  }
  /** A shop window in `n` parts with a warm shelf light inside. */
  shop(x, y, z, w, h, n, glass = LIT, frame = TRIM) { this.w(x, y, z, w, h, glass, frame, 0.016, 0.02); for (let i = 1; i < n; i++) this.b(0.01, h, 0.016, frame, x - w / 2 + (w * i) / n, y, z + 0.008); return this.q(w, h * 0.35, GLOW, x, y, z + 0.003); }
  door(x, y, z, w, h, frame, glass = GLASS) { return this.w(x, y + 0.004, z, w, h, glass, frame, 0.014, 0.022).b(0.008, h, 0.014, frame, x, y, z + 0.008); }
  /** A striped awning that leans out of the wall. */
  awn(x, y, z, w, d, h, n, a, b2 = TRIM) { const s = w / n; for (let i = 0; i < n; i++) { const l = x - w / 2 + i * s, r = l + s, c = i % 2 ? b2 : a; this.face([V(l, y + h, z), V(r, y + h, z), V(r, y, z + d), V(l, y, z + d)], c, V(0, 1, 1)).face([V(l, y, z + d), V(r, y, z + d), V(r, y - 0.022, z + d), V(l, y - 0.022, z + d)], c, V(0, 0, 1)); } this.face([V(x - w / 2, y + h, z), V(x + w / 2, y + h, z), V(x + w / 2, y - 0.02, z + d - 0.004), V(x - w / 2, y - 0.02, z + d - 0.004)], '#b9a98d', V(0, -1, -1)); for (const e of [-1, 1]) this.face([V(x + (e * w) / 2, y + h, z), V(x + (e * w) / 2, y, z + d), V(x + (e * w) / 2, y - 0.02, z)], e < 0 ? a : n % 2 ? a : b2, V(e, 0, 0)); return this; }
  /** A lettered board: `n` is a cell of the canvas. It leans back by `lean`, so it is read from above. */
  sign(n, w, h, x, y, z, { lean = 0.35, d = 0.025, ry = 0, glow = 1 } = {}) {
    const [u0, v0, u1, v1] = cellUV(n), S = SIGNS[n];
    return this.in(x, y, z, (k) => { k.r(w + 0.02, h + 0.02, d, S.bg, 0, -0.01, -d / 2, 0.006); k.ao = false; k.face([V(-w / 2, 0, 0.001), V(w / 2, 0, 0.001), V(w / 2, h, 0.001), V(-w / 2, h, 0.001)], new Color('#ffffff').multiplyScalar(glow), V(0, 0, 1), [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]); k.ao = true; }, { rx: -lean, ry });
  }
  // ---- small life
  plate(c = PAVE) { this.ao = false; this.r(0.88, 0.03, 0.74, c, 0, 0, 0, 0.012); this.ao = true; return this; }
  /** Walls with a light rim and a sunk flat roof. */
  block(w, h, d, wall, x, y, z, rim = TRIM, roof = ROOF, e = 0.022) { this.r(w, h, d, wall, x, y, z, 0.01); const t = y + h; for (const s of [-1, 1]) this.b(w + 0.016, 0.03, e, rim, x, t - 0.004, z + s * (d / 2 - e / 2 + 0.008)).b(e, 0.03, d - e * 2 + 0.016, rim, x + s * (w / 2 - e / 2 + 0.008), t - 0.004, z); return this.q(w - e, d - e, roof, x, t + 0.004, z, true); }
  tree(x, z, s = 1, c = LEAF, y = 0.03) { return this.c(0.014 * s, 0.1 * s, BARK, x, y, z, 0.8, 5).s(0.075 * s, c, x, y + 0.15 * s, z, 1.05, 7, 4).s(0.05 * s, c, x + 0.045 * s, y + 0.12 * s, z + 0.03 * s, 1, 6, 4); }
  pine(x, z, s = 1, c = PINE, y = 0.03) { this.c(0.014 * s, 0.06 * s, BARK, x, y, z, 1, 5); for (let i = 0; i < 3; i++) this.c((0.09 - i * 0.02) * s, 0.1 * s, c, x, y + (0.05 + i * 0.065) * s, z, 0, 7); return this; }
  bush(x, z, s = 1, c = LEAF, y = 0.03) { return this.s(0.04 * s, c, x, y + 0.02 * s, z, 0.9, 6, 4); }
  box(x, y, z, w = 0.07, h = 0.06, d = 0.06, tape = RED, c = KRAFT, ry = 0) { return this.in(x, y, z, (k) => k.b(w, h, d, c).b(w * 0.22, h + 0.003, d + 0.004, tape), { ry }); }
  man(x, z, c, y = 0.03, s = 1) { return this.l([[0.02 * s, 0], [0.026 * s, 0.045 * s], [0.012 * s, 0.075 * s]], [INK, c], x, y, z, 6).s(0.018 * s, SKIN, x, y + 0.09 * s, z, 1, 6, 4); }
  wheels(l, w, r = 0.022) { for (const x of [-1, 1]) for (const z of [-1, 1]) this.in(x * l, r, z * w, (k) => k.c(r, 0.014, INK, 0, -0.007, 0, 1, 6), { rx: PI / 2 }); return this; }
  /** A car looks along +x of its own frame. */
  car(x, z, c, ry = 0, y = 0.03) { return this.in(x, y, z, (k) => k.wheels(0.055, 0.038).r(0.19, 0.045, 0.085, c, 0, 0.016, 0, 0.01).fr(0.12, 0.078, 0.042, 0.075, 0.064, GLASS, -0.01, 0.06, 0).b(0.07, 0.006, 0.062, c, -0.01, 0.1, 0).b(0.004, 0.014, 0.06, LIT, 0.095, 0.034, 0), { ry }); }
  van(x, z, c, stripe, ry = 0, y = 0.03, sg = 0) { return this.in(x, y, z, (k) => { k.wheels(0.08, 0.05, 0.026).r(0.18, 0.13, 0.115, c, -0.04, 0.02, 0, 0.012).r(0.085, 0.05, 0.11, c, 0.085, 0.02, 0, 0.012).fr(0.07, 0.108, 0.058, 0.03, 0.1, GLASS, 0.08, 0.07, 0, -0.015).b(0.182, 0.022, 0.119, stripe, -0.04, 0.045, 0).b(0.004, 0.016, 0.08, LIT, 0.128, 0.04, 0); if (sg) k.sign(sg, 0.15, 0.04, -0.04, 0.085, 0.0585, { lean: 0, d: 0.004 }); }, { ry }); }
  ac(x, y, z, s = 1) { return this.r(0.09 * s, 0.05 * s, 0.07 * s, '#d5d8d6', x, y, z, 0.006).c(0.024 * s, 0.006, SLATE, x, y + 0.05 * s, z, 1, 8); }
  lamp(x, z, h = 0.2, y = 0.03) { return this.c(0.007, h, INK, x, y, z, 1, 5).s(0.02, LIT, x, y + h, z, 1, 6, 4); }
  merge() {
    const g = new BufferGeometry(); for (const [n, a, s] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['uv', this.uv, 2]]) g.setAttribute(n, new Float32BufferAttribute(a, s));
    this.pos = []; this.nor = []; this.col = []; this.uv = []; return g;
  }
}

/** Extra floors of an upgrade grow under the building, so its roof and its telling thing never change. Returns the height they add. */
const FLOOR = 0.085;
const floors = (k, o, x, z, w, d, main, second = TRIM) => {
  const n = Math.min(4, o.level || 0), top = o.level === 5; for (let i = 0; i < n; i++) { const y = 0.03 + i * FLOOR; k.r(w, FLOOR, d, i % 2 ? WALL : TRIM, x, y, z, 0.006).b(w + 0.014, 0.014, d + 0.014, top ? GOLD : main, x, y + FLOOR - 0.014, z); const m = Math.max(3, Math.round(w / 0.11)); for (let q = 0; q < m; q++) k.w(x - w / 2 + ((q + 0.5) * w) / m, y + 0.018, z + d / 2, (w / m) * 0.55, 0.042, LIT, second, 0.008, 0.01); }
  return n * FLOOR;
};

const S = {
  nova: sign('НОВА ПОШТА', C.nova[0], '#fff', 5.2), 
  atb: sign('АТБ', C.atb[0], '#fff', 2.5, 'Unbounded'), rozetka: sign('ROZETKA', '#05713c', '#fff', 5, 'Unbounded'), smartass: sign('SMARTASS', C.smartass[0], C.smartass[1], 5.3, 'Unbounded'),
  kulynychi: sign('КУЛИНИЧІ', '#f3cfc0', C.kulynychi[0], 4.9), avrora: sign('АВРОРА', '#fffaf0', C.avrora[1], 3.4, 'Unbounded'), aroma: sign('AROMA KAVA', C.aroma[1], '#ff9a4d', 4.5), lviv: sign('ЛЬВІВСЬКІ КРУАСАНИ', '#2b3034', '#f4d9a8', 6.1), puzata: sign('ПУЗАТА ХАТА', C.puzata[1], '#fff3d6', 4.7),
  prostor: sign('PROSTOR', C.prostor[0], '#fff', 5.1, 'Unbounded'), podorozhnyk: sign('ПОДОРОЖНИК', C.podorozhnyk[0], '#fff', 5.6), eva: sign('EVA', '#fffaf0', C.eva[0], 2.6, 'Unbounded'), fora: sign('ФОРА', C.fora[0], '#fff', 2.6, 'Unbounded'), silpo: sign('СІЛЬПО', '#fffaf0', '#f2700a', 3.2, 'Unbounded'),
  budmen: sign('БУДМЕН', C.budmen[0], '#fff', 4, 'Unbounded'), jysk: sign('JYSK', C.jysk[0], '#fff', 2.6, 'Unbounded'), epicentr: sign('ЕПІЦЕНТР', '#0e4fa3', '#fff', 4.8, 'Unbounded'), foxtrot: sign('ФОКСТРОТ', '#fffaf0', '#e4531a', 4.8), comfy: sign('COMFY', C.comfy[0], '#fff', 3.1, 'Unbounded'),
  oschad: sign('ОЩАДБАНК', C.oschad[0], '#f6dc93', 6.2, 'Unbounded'), mono: sign('monobank', '#16171d', '#fff', 3.8, 'Unbounded'), privat: sign('ПРИВАТБАНК', C.privat[0], '#fff', 5.5), bukovel: sign('БУКОВЕЛЬ', C.bukovel[0], '#fff', 4.3),
  ukrposhta: sign('УКРПОШТА', C.ukrposhta[0], '#2f2f2f', 4.7), uz: sign('УКРЗАЛІЗНИЦЯ', C.uz[0], '#fff', 6.6), okko: sign('ОККО', C.okko[1], '#8be02f', 2.8, 'Unbounded'), kyivstar: sign('КИЇВСТАР', C.kyivstar[0], '#fff', 4.4), yasno: sign('YASNO', C.yasno[1], '#ffc13d', 3.2, 'Unbounded'),
  start: sign('СТАРТ', RED, '#fff', 3.4, 'Unbounded'), pound: sign('ШТРАФМАЙДАНЧИК', '#2f3b4a', '#ffd23f', 7), parking: sign('P', '#2464c4', '#fff', 1, 'Unbounded'),
};

// ---- shared by the spaces that are not businesses
/** The hryvnia sign, `h` high, seen from the front. */
const uah = (k, h, c, x = 0, y = 0, z = 0) => { const r = h / 4.4, t = h * 0.062; k.arc(r, t, c, x, y + r, z, PI * 0.88, -PI / 2, 8, 4).arc(r, t, c, x, y - r, z, PI / 2, PI * 1.88, 8, 4); for (const s of [-1, 1]) k.b(h * 0.74, t * 1.5, t * 1.6, c, x, y + s * h * 0.085 - t * 0.75, z); };
/** A standing coin with the sign on both faces. */
const coin = (k, r, x, y, z, o = {}) => k.in(x, y, z, () => { const d = r * 0.24; k.in(0, 0, -d / 2, () => k.l([[r * 0.95, 0], [r, d * 0.2], [r, d * 0.8], [r * 0.95, d], [r * 0.8, d], [r * 0.78, d * 0.8], [0, d * 0.8]], [GOLD, '#d9a233', GOLD, '#ffdf8a', '#d9a233', '#f8cf62'], 0, 0, 0, 16), { rx: PI / 2 }); k.in(0, 0, 0, () => k.c(r * 0.78, 0.002, '#f8cf62', 0, d / 2, 0, 1, 14), { rx: -PI / 2 }); uah(k, r * 1.05, '#9a6212', 0, 0, d * 0.34); k.in(0, 0, 0, () => uah(k, r * 1.05, '#9a6212', 0, 0, d / 2), { ry: PI }); }, o);
const pile = (k, n, x, z, r = 0.04) => { for (let i = 0; i < n; i++) k.c(r, 0.016, i % 2 ? GOLD : '#f6d684', x + (i % 2) * 0.006, 0.03 + i * 0.0165, z, 1, 10); };
/** A strip of paper through the points [y, z], with a printed line on every piece but the bare ones. */
const paper = (k, pts, w, x, ink = () => IRON) => { for (let i = 0; i < pts.length - 1; i++) { const [y, z] = pts[i], [y2, z2] = pts[i + 1], n = V(0, z2 - z, y - y2).normalize(), at = (u, t, o) => V(x + u, y + (y2 - y) * t + n.y * o, z + (z2 - z) * t + n.z * o), q = (a, b, t, t2, o, c, s = 1) => k.face([at(a, t, o), at(b, t, o), at(b, t2, o), at(a, t2, o)], c, n.clone().multiplyScalar(s)); q(-w / 2, w / 2, 0, 1, 0, '#fffdf5'); q(-w / 2, w / 2, 0, 1, -0.002, '#e4dccb', -1); const c = ink(i); if (c) { q(-w * 0.38, w * 0.08, 0.36, 0.64, 0.003, c); q(w * 0.2, w * 0.38, 0.36, 0.64, 0.003, c); } } };

export const MODELS = {
  kulynychi: (k, o = {}) => {
    const [navy, pink] = C.kulynychi, crust = '#d08a3e'; k.plate(); const h = floors(k, o, -0.06, -0.14, 0.56, 0.32, navy);
    k.in(0, h, 0, () => {
      k.r(0.54, 0.26, 0.3, navy, -0.06, 0.03, -0.14, 0.03).r(0.6, 0.03, 0.36, TRIM, -0.06, 0.29, -0.14, 0.012);
      k.shop(-0.13, 0.125, 0.01, 0.34, 0.11, 1).r(0.38, 0.018, 0.07, WOOD, -0.13, 0.108, 0.04, 0.005).door(0.14, 0.03, 0.01, 0.09, 0.18, pink); for (let i = 0; i < 5; i++) k.s(0.028, i % 2 ? '#e0a558' : crust, -0.25 + i * 0.06, 0.142, 0.035, 0.7, 7, 4);
      k.awn(-0.06, 0.225, 0.01, 0.56, 0.1, 0.055, 10, pink);
      // the thing on the roof: a loaf as long as the kiosk
      k.in(-0.06, 0.42, -0.17, () => { k.in(0, 0, 0, () => k.l([[0, -0.27], [0.07, -0.245], [0.115, -0.17], [0.13, 0], [0.115, 0.17], [0.07, 0.245], [0, 0.27]], crust, 0, 0, 0, 12, true, 0.85), { rz: PI / 2 }); for (let i = 0; i < 4; i++) k.in(-0.145 + i * 0.097, 0.082, 0.02, () => k.l([[0, -0.075], [0.022, -0.03], [0.022, 0.03], [0, 0.075]], '#f3d08f', 0, 0, 0, 6, true), { rx: PI / 2 - 0.2, ry: 0.6 }); });
      k.sign(S.kulynychi, 0.44, 0.09, -0.06, 0.315, 0.055, { lean: 0.55 });
    });
    k.r(0.12, 0.05, 0.09, WOOD, 0.33, 0.03, -0.02, 0.006); for (let i = 0; i < 3; i++) k.in(0.3 + i * 0.03, 0.09, -0.02, () => k.l([[0, -0.05], [0.017, -0.03], [0.017, 0.03], [0, 0.05]], '#e0a558', 0, 0, 0, 6, true), { rx: PI / 2 });
    for (const [x, z, a] of [[-0.36, 0.11, 0], [-0.3, 0.15, 0.5]]) k.l([[0.04, 0], [0.05, 0.04], [0.036, 0.085], [0.022, 0.09], [0.034, 0.105]], '#f1e7cf', x, 0.03, z, 7);
    k.man(-0.12, 0.15, '#c4503c').man(0.02, 0.24, '#4f8f5b').tree(0.35, -0.24, 1.15).tree(0.34, 0.24, 0.8).bush(-0.35, 0.28).bush(0.23, 0.3, 0.8, '#8cc267');
  },
  avrora: (k, o = {}) => {
    const [yel, red] = C.avrora; k.plate(); const h = floors(k, o, -0.04, -0.15, 0.7, 0.36, red);
    k.in(0, h, 0, () => {
      k.block(0.7, 0.26, 0.36, yel, -0.04, 0.03, -0.15, TRIM, '#d3c6a6').shop(-0.22, 0.055, 0.03, 0.26, 0.13, 3).door(0.03, 0.03, 0.03, 0.12, 0.165, red, LIT).shop(0.2, 0.055, 0.03, 0.14, 0.13, 2);
      k.r(0.72, 0.09, 0.05, yel, -0.04, 0.2, 0.05, 0.01).sign(S.avrora, 0.4, 0.12, -0.1, 0.285, 0.085, { lean: 0.5 });
      for (const [x, y, r, c] of [[0.2, 0.31, 0.06, red], [-0.345, 0.3, 0.035, TRIM]]) k.in(x, y, 0.06, () => k.c(r, 0.018, c, 0, 0, 0, 1, 14).c(r * 0.62, 0.021, c === red ? yel : red, 0, 0, 0, 1, 10), { rx: PI / 2 - 0.4 });
      // the thing on the roof: a bucket with all that a home needs
      k.in(0.13, 0.295, -0.2, () => { k.l([[0.085, 0], [0.12, 0.16], [0.13, 0.165], [0.13, 0.185], [0.112, 0.185], [0.1, 0.13], [0, 0.13]], ['#3fa7d6', '#3fa7d6', TRIM, TRIM, '#2b7fa8', '#2b7fa8'], 0, 0, 0, 12); k.in(-0.05, 0.12, 0, () => k.c(0.011, 0.27, WOOD, 0, 0, 0, 1, 6).r(0.13, 0.03, 0.05, red, 0, 0.27, 0, 0.006).fr(0.12, 0.045, 0.06, 0.16, 0.05, '#f5d36b', 0, 0.3, 0), { rz: 0.35 }).in(0.05, 0.12, 0.02, () => k.c(0.011, 0.2, TRIM, 0, 0, 0, 1, 6).s(0.05, '#ee6fa5', 0, 0.24, 0, 1.2, 8, 5), { rz: -0.35 }); });
      k.ac(-0.28, 0.294, -0.24);
    });
    for (const [x, c] of [[-0.31, '#3fa7d6'], [-0.2, '#6cbf57'], [-0.09, '#ee6fa5']]) k.fr(0.08, 0.06, 0.05, 0.095, 0.075, TRIM, x, 0.03, 0.12).s(0.03, c, x - 0.018, 0.09, 0.12, 0.8, 6, 4).s(0.028, yel, x + 0.02, 0.09, 0.125, 0.8, 6, 4);
    k.man(0.06, 0.16, red).man(0.2, 0.25, '#3f7fb8').box(0.225, 0.03, 0.27, 0.035, 0.05, 0.025, red, yel).tree(0.36, 0.08, 1).bush(0.37, 0.25).tree(-0.36, 0.25, 0.8).lamp(-0.18, 0.29, 0.17);
  },
  aroma: (k, o = {}) => {
    const [org, dark] = C.aroma; k.plate(); const h = floors(k, o, -0.1, -0.12, 0.44, 0.42, org);
    k.in(-0.1, h, -0.12, () => {
      // a round coffee point under a giant paper cup
      k.l([[0.23, 0], [0.23, 0.05], [0.225, 0.05], [0.225, 0.2], [0.25, 0.2], [0.25, 0.27], [0.235, 0.28], [0, 0.28]], [dark, dark, org, org, org, TRIM, '#b9aa8f'], 0, 0.03, 0, 16);
      for (const a of [-0.62, 0, 0.62]) k.in(0, 0, 0, () => k.w(0, 0.095, 0.222, 0.13, 0.1, LIT, dark, 0.012, 0.014), { ry: a }); k.in(0, 0, 0, () => k.r(0.42, 0.014, 0.1, WOOD, 0, 0.082, 0.24, 0.004));
      k.l([[0.105, 0], [0.12, 0.09], [0.128, 0.09], [0.145, 0.2], [0.137, 0.2], [0.148, 0.28], [0.165, 0.28], [0.165, 0.305], [0.14, 0.315], [0.13, 0.345], [0, 0.345]], ['#fffaf0', '#fffaf0', org, org, '#fffaf0', dark, dark, dark, dark, dark], 0, 0.31, -0.02, 16).c(0.013, 0.012, TRIM, 0.06, 0.655, 0.03, 1, 6);
      k.sign(S.aroma, 0.42, 0.1, 0, 0.235, 0.29, { lean: 0.35 });
    });
    k.in(0.27, 0.03, 0.17, () => { k.c(0.012, 0.22, TRIM, 0, 0, 0, 1, 6).l([[0.15, 0], [0.075, 0.05], [0, 0.075]], [org, TRIM], 0, 0.19, 0, 8).c(0.055, 0.012, WOOD, 0, 0.075, 0, 1, 10); for (const s of [-1, 1]) k.r(0.05, 0.045, 0.05, dark, s * 0.095, 0, 0.02, 0.006); });
    k.in(0.3, 0.03, -0.12, () => { k.c(0.012, 0.2, TRIM, 0, 0, 0, 1, 6).l([[0.12, 0], [0.06, 0.045], [0, 0.065]], [TRIM, org], 0, 0.17, 0, 8).c(0.045, 0.012, WOOD, 0, 0.07, 0, 1, 10); });
    k.man(-0.12, 0.2, '#3f7fb8').man(-0.02, 0.24, '#e0b13f').e([[-0.035, 0], [0.035, 0], [0.028, 0.1], [-0.028, 0.1]], 0.03, dark, -0.26, 0.03, 0.27).q(0.042, 0.06, '#f6d9b8', -0.26, 0.05, 0.286).tree(-0.37, 0.12, 0.95).bush(-0.37, 0.27).tree(0.37, -0.28, 1).bush(0.12, 0.3, 0.8, '#8cc267');
  },
  lviv: (k, o = {}) => {
    const [dark, crust] = C.lviv, tile = '#b9553d'; k.plate('#d3cbbb'); const h = floors(k, o, -0.05, -0.17, 0.62, 0.32, crust);
    k.in(0, h, 0, () => {
      // two old houses wall to wall, the left one with a stepped gable
      k.r(0.32, 0.5, 0.3, '#f0c987', -0.2, 0.03, -0.17, 0.006).e([[-0.17, 0], [0.17, 0], [0.17, 0.05], [0.12, 0.05], [0.12, 0.11], [0.07, 0.11], [0.07, 0.17], [0.035, 0.2], [-0.035, 0.2], [-0.07, 0.17], [-0.07, 0.11], [-0.12, 0.11], [-0.12, 0.05], [-0.17, 0.05]], 0.035, TRIM, -0.2, 0.53, -0.035).g(0.31, 0.16, 0.27, tile, -0.2, 0.53, -0.185, true).s(0.022, GOLD, -0.2, 0.745, -0.035, 1, 7, 4);
      k.r(0.3, 0.42, 0.28, '#8fb7a6', 0.11, 0.03, -0.18, 0.006).b(0.32, 0.018, 0.3, TRIM, 0.11, 0.45, -0.18).g(0.33, 0.13, 0.33, tile, 0.11, 0.465, -0.18).r(0.05, 0.12, 0.05, '#c98565', 0.2, 0.52, -0.23, 0.005).b(0.07, 0.07, 0.08, TRIM, 0.07, 0.49, -0.06).q(0.045, 0.045, LIT, 0.07, 0.5, -0.019).g(0.09, 0.035, 0.1, tile, 0.07, 0.56, -0.06, true);
      for (const y of [0.24, 0.385]) for (const x of [-0.285, -0.2, -0.115]) k.w(x, y, -0.02, 0.045, 0.085, LIT, TRIM, 0.011, 0.012); for (const x of [0.03, 0.11, 0.19]) k.w(x, 0.3, -0.04, 0.045, 0.085, LIT, TRIM, 0.011, 0.012);
      k.q(0.04, 0.05, LIT, -0.2, 0.6, -0.0165);
      k.r(0.34, 0.17, 0.04, dark, -0.2, 0.03, -0.01, 0.006).shop(-0.26, 0.055, 0.01, 0.16, 0.115, 2, LIT, crust).door(-0.1, 0.03, 0.01, 0.075, 0.14, crust, LIT).shop(0.11, 0.055, -0.04, 0.22, 0.12, 3, LIT, dark).awn(0.11, 0.2, -0.04, 0.28, 0.09, 0.05, 7, dark);
      k.sign(S.lviv, 0.58, 0.096, -0.06, 0.2, 0.065, { lean: 0.4 });
      // the croissant hangs over the door
      k.in(-0.2, 0.47, 0.05, () => { for (let i = 0; i < 7; i++) { const a = (i - 3) / 3, r = 0.068 - a * a * 0.04; k.in(a * 0.145, -a * a * 0.075, a * a * 0.02, () => k.s(r, i % 2 ? crust : '#c98234', 0, 0, 0, 1, 8, 5), { rz: -a * 0.7 }); } }, { rx: -0.3 });
    });
    for (const [x, z] of [[0.1, 0.13], [0.27, 0.2]]) { k.c(0.05, 0.01, WOOD, x, 0.09, z, 1, 9).c(0.008, 0.06, INK, x, 0.03, z, 1, 5); for (const s of [-1, 1]) k.b(0.04, 0.04, 0.04, crust, x + s * 0.07, 0.03, z + 0.01); }
    k.man(-0.12, 0.13, '#4b6ea8').man(0.17, 0.24, '#c4503c').lamp(-0.37, 0.14, 0.24).tree(0.36, -0.12, 1.05).c(0.045, 0.045, '#b86a4a', -0.31, 0.03, 0.22, 1.1, 8).bush(-0.31, 0.22, 1, LEAF, 0.065).c(0.04, 0.04, '#b86a4a', 0.37, 0.03, 0.09, 1.1, 8).bush(0.37, 0.09, 0.9, '#8cc267', 0.06);
  },
  puzata: (k, o = {}) => {
    const [straw, red] = C.puzata, S1 = '#e3b65c', S2 = '#c8953f'; k.plate('#cfd3a6'); const h = floors(k, o, -0.03, -0.11, 0.52, 0.44, red);
    k.in(-0.03, h, -0.11, () => {
      // the walls have a belly, the roof is a straw hat
      k.l([[0.25, 0], [0.292, 0.05], [0.305, 0.12], [0.285, 0.2], [0.25, 0.25]], ['#fffaf0', '#fffaf0', '#fffaf0', '#fffaf0'], 0, 0.03, 0, 16, true, 1, 0.82).l([[0.258, 0], [0.297, 0.042]], '#7fa6c9', 0, 0.03, 0, 16, false, 1, 0.82);
      k.l([[0.36, 0], [0.365, 0.03], [0.275, 0.165], [0.27, 0.145], [0.165, 0.29], [0.16, 0.27], [0.05, 0.4], [0, 0.415]], [S2, S1, S2, straw, S2, S1, S2], 0, 0.245, 0, 14, false, 1, 0.84).r(0.15, 0.03, 0.04, S2, 0, 0.645, 0, 0.01);
      k.r(0.075, 0.2, 0.075, '#fffaf0', 0.17, 0.42, -0.07, 0.008).b(0.09, 0.022, 0.09, red, 0.17, 0.615, -0.07); for (const [x, y, r] of [[0.185, 0.67, 0.026], [0.21, 0.715, 0.034]]) k.s(r, '#f4f1ea', x, y, -0.07, 1, 7, 4);
      for (const a of [-0.75, 0.75]) k.in(0, 0, 0, () => { k.w(0, 0.115, 0.268, 0.075, 0.075, LIT, '#4d86b8', 0.013, 0.014); for (const s of [-1, 1]) k.b(0.032, 0.095, 0.008, '#4d86b8', s * 0.07, 0.105, 0.272); }, { ry: a });
      k.door(0, 0.03, 0.252, 0.09, 0.15, WOOD, LIT).sign(S.puzata, 0.42, 0.09, 0, 0.245, 0.325, { lean: 0.5 });
    });
    // wattle fence with pots, sunflowers, a set table
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const x = s * (0.16 + i * 0.075); k.c(0.009, 0.1, BARK, x, 0.03, 0.31, 1, 5); if (i < 3) for (const y of [0.05, 0.075]) k.b(0.078, 0.013, 0.013, y > 0.06 ? WOOD : BARK, x + s * 0.0375, y, 0.31 + (i % 2 ? 0.006 : -0.006)); }
    for (const x of [-0.31, 0.235]) k.l([[0.012, 0], [0.026, 0.022], [0.014, 0.042], [0.018, 0.05]], red, x, 0.12, 0.31, 7);
    for (const [x, z, t] of [[-0.38, 0.17, 0.2], [-0.32, 0.22, 0.15], [0.37, 0.18, 0.18]]) k.c(0.006, t, PINE, x, 0.03, z, 1, 4).in(x, 0.03 + t, z, () => k.c(0.045, 0.012, '#ffc93a', 0, 0, 0, 0.8, 9).c(0.022, 0.018, BARK, 0, 0, 0, 0.9, 7), { rx: 0.7 });
    k.r(0.15, 0.012, 0.08, WOOD, 0.25, 0.085, 0.19, 0.004).b(0.1, 0.055, 0.03, BARK, 0.25, 0.03, 0.19).c(0.02, 0.025, red, 0.23, 0.097, 0.19, 1.1, 7).man(0, 0.22, red).tree(0.37, -0.26, 1.05, '#8cb84f').tree(-0.38, -0.25, 0.9);
  },
  prostor: (k, o = {}) => {
    const [pink] = C.prostor, pale = '#ffd3ea'; k.plate(); const h = floors(k, o, -0.09, -0.14, 0.58, 0.38, pink);
    k.in(0, h, 0, () => {
      k.block(0.58, 0.24, 0.36, TRIM, -0.09, 0.03, -0.15, pink, '#d9c9cf').r(0.36, 0.16, 0.26, pink, -0.17, 0.27, -0.18, 0.012).b(0.3, 0.004, 0.2, pale, -0.17, 0.43, -0.18);
      k.w(-0.25, 0.31, -0.05, 0.13, 0.08, LIT, TRIM).w(-0.085, 0.31, -0.05, 0.13, 0.08, LIT, TRIM);
      k.shop(-0.24, 0.055, 0.03, 0.24, 0.15, 3, LIT, pink).door(-0.03, 0.03, 0.03, 0.11, 0.17, pink, LIT).shop(0.12, 0.055, 0.03, 0.12, 0.15, 1, LIT, pink).r(0.6, 0.018, 0.09, pink, -0.09, 0.235, 0.075, 0.005);
      k.sign(S.prostor, 0.5, 0.098, -0.09, 0.255, 0.105, { lean: 0.45 });
    });
    // a lipstick as tall as the house
    k.in(0.31, 0.03, -0.1, () => k.l([[0.085, 0], [0.085, 0.2], [0.078, 0.2], [0.078, 0.215], [0.07, 0.215], [0.07, 0.33], [0.055, 0.33], [0.055, 0.44]], [INK, INK, GOLD, GOLD, GOLD, GOLD, pink], 0, 0, 0, 14).in(0, 0.44, 0, () => { const n = 14, a = [], b = []; for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n) * 2 * PI, x = Math.sin(t) * 0.055, z = Math.cos(t) * 0.055; a.push(V(x, 0, z)); b.push(V(x, 0.075 - x * 0.75 - z * 0.75, z)); } k.face(b, '#ff5cb8', V(0.6, 1, 0.6)); a.forEach((p, i) => k.face([p, a[(i + 1) % n], b[(i + 1) % n], b[i]], pink, V(p.x, 0, p.z))); }));
    k.in(0.22, 0.03, 0.18, () => k.c(0.06, 0.028, INK, 0, 0, 0, 1, 14).c(0.05, 0.03, '#ff9fc9', 0, 0, 0, 1, 12)).in(0.33, 0.03, 0.2, () => k.c(0.05, 0.05, TRIM, 0, 0, 0, 1, 12).c(0.052, 0.018, pink, 0, 0.05, 0, 1, 12));
    k.man(-0.05, 0.17, pink).man(-0.13, 0.22, '#5b48b0').tree(-0.37, 0.14, 0.95).bush(-0.36, 0.27, 1, '#f0a3cb').bush(-0.28, 0.29, 0.8, '#8cc267').bush(0.08, 0.3, 0.8, '#f0a3cb').lamp(0.12, 0.13, 0.15);
  },
  podorozhnyk: (k, o = {}) => {
    const [grn, mint] = C.podorozhnyk; k.plate(); const h = floors(k, o, -0.05, -0.14, 0.52, 0.34, grn);
    k.in(-0.05, h, -0.14, () => {
      k.r(0.5, 0.34, 0.32, TRIM, 0, 0.03, 0, 0.008).b(0.51, 0.02, 0.33, mint, 0, 0.2, 0).fr(0.58, 0.4, 0.13, 0.26, 0.1, grn, 0, 0.37, 0).b(0.58, 0.016, 0.4, TRIM, 0, 0.357, 0);
      // the cross stands on the ridge, leaves of plantain hug it
      k.in(0, 0.5, 0, () => { k.r(0.22, 0.075, 0.07, '#17a673', 0, 0.075, 0, 0.012).r(0.075, 0.225, 0.075, '#17a673', 0, 0, 0, 0.012).q(0.17, 0.03, '#eafff4', 0, 0.098, 0.0355).q(0.03, 0.17, '#eafff4', 0, 0.027, 0.038); });
      for (const x of [-0.16, 0, 0.16]) k.w(x, 0.235, 0.16, 0.08, 0.08, LIT, TRIM, 0.013).b(0.1, 0.02, 0.03, mint, x, 0.205, 0.175);
      k.shop(-0.14, 0.055, 0.16, 0.17, 0.12, 2, LIT, grn).door(0.02, 0.03, 0.16, 0.1, 0.15, grn, LIT).shop(0.16, 0.055, 0.16, 0.12, 0.12, 1, LIT, grn);
      k.sign(S.podorozhnyk, 0.5, 0.094, 0, 0.362, 0.225, { lean: 0.75 });
    });
    const leaf = (x, z, s) => k.in(x, 0.03, z, () => { for (let i = 0; i < 6; i++) k.in(0, 0, 0, () => k.face([V(0, 0.005, 0), V(0.04, 0.032, 0.035), V(0.042, 0.045, 0.085), V(0, 0.045, 0.14), V(-0.042, 0.045, 0.085), V(-0.04, 0.032, 0.035)], i % 2 ? '#5fb96b' : '#3f9a57', V(0, 1, -0.3)), { ry: i * 1.047 }); for (const [a, b] of [[0, 0.14], [0.02, 0.1]]) k.c(0.006, b, '#8aa95b', a, 0, 0, 1, 4).s(0.013, '#a98b52', a, b, 0, 2.4, 6, 4); }, { s });
    leaf(-0.34, 0.2, 0.95); leaf(0.33, 0.24, 1.05); leaf(0.13, 0.29, 0.6);
    k.in(0.32, 0.065, 0.02, () => k.l([[0, -0.085], [0.028, -0.07], [0.036, -0.045], [0.036, 0], [0.036, 0.045], [0.028, 0.07], [0, 0.085]], [TRIM, TRIM, TRIM, RED, RED, RED], 0, 0, 0, 9, true), { rz: 1.2, ry: 0.5 }).c(0.038, 0.02, '#ffd35c', 0.35, 0.03, 0.11, 1, 10);
    k.man(-0.03, 0.14, TRIM).man(-0.12, 0.23, '#c4503c').lamp(-0.37, 0.05, 0.2).tree(0.36, -0.24, 1.1);
  },
  eva: (k, o = {}) => {
    const [org, grn] = C.eva; k.plate(); const h = floors(k, o, -0.06, -0.14, 0.6, 0.36, org);
    k.in(-0.06, h, -0.14, () => {
      // a pavilion with a round glass front under an orange lid
      k.l([[0.31, 0], [0.31, 0.035], [0.3, 0.035], [0.3, 0.2]], [org, org, LIT], 0, 0.03, 0, 20, false, 1, 0.64).l([[0.335, 0], [0.345, 0.02], [0.345, 0.075], [0.325, 0.095], [0, 0.1]], [org, org, org, '#ffa24a'], 0, 0.23, 0, 20, false, 1, 0.68);
      for (let i = -4; i < 5; i++) { const a = i * 0.36; k.b(0.012, 0.17, 0.012, TRIM, Math.sin(a) * 0.303, 0.065, Math.cos(a) * 0.195); } k.door(0, 0.03, 0.196, 0.1, 0.16, grn, LIT);
      for (const [x, z, a, s] of [[0.24, -0.02, -0.6, 1], [0.17, -0.1, 0.5, 0.8]]) k.in(x, 0.33, z, () => { const L = [V(0, 0, 0), V(0.06, 0.09, 0.02), V(0.05, 0.18, 0.03), V(0, 0.25, 0), V(-0.04, 0.13, -0.02)]; k.face(L, grn, V(0, 0.2, 1)).face(L.map((p) => p.clone().add(V(0, 0, -0.004))), '#2f8a1e', V(0, -0.2, -1)); }, { rz: a, s });
      // the thing on the roof: a bottle of scent
      k.in(-0.07, 0.33, -0.05, () => k.r(0.22, 0.17, 0.11, '#ffb3cf', 0, 0, 0, 0.03).r(0.17, 0.09, 0.112, '#ff7fae', 0, 0.02, 0, 0.02).q(0.1, 0.05, TRIM, 0, 0.06, 0.0565).c(0.034, 0.028, GOLD, 0, 0.17, 0, 1, 10).r(0.075, 0.075, 0.075, GOLD, 0, 0.198, 0, 0.012), { ry: 0.2 });
      k.sign(S.eva, 0.27, 0.105, 0, 0.255, 0.255, { lean: 0.4 });
    });
    k.man(-0.04, 0.17, grn).man(0.14, 0.22, '#a55bb5').in(0.31, 0.03, 0.17, () => k.l([[0.035, 0], [0.04, 0.1], [0.018, 0.12], [0.018, 0.14], [0.026, 0.14], [0.026, 0.165], [0, 0.165]], ['#7fd0c8', '#7fd0c8', TRIM, TRIM, TRIM, TRIM], 0, 0, 0, 10)).in(0.37, 0.03, 0.23, () => k.l([[0.03, 0], [0.032, 0.06], [0, 0.065]], ['#fff', org], 0, 0, 0, 9));
    k.tree(-0.37, 0.17, 0.95).bush(-0.3, 0.27, 1, '#ffb066').bush(-0.22, 0.3, 0.8).tree(0.37, -0.22, 1.05).bush(0.22, 0.3, 0.8, '#ffb066');
  },
  fora: (k, o = {}) => {
    const [grn, red] = C.fora; k.plate(); const h = floors(k, o, -0.12, -0.14, 0.52, 0.38, grn);
    k.in(-0.12, h, -0.14, () => {
      // a corner shop under a wide green gable
      k.r(0.5, 0.22, 0.36, TRIM, 0, 0.03, 0, 0.008).e([[-0.25, 0], [0.25, 0], [0, 0.2]], 0.34, TRIM, 0, 0.25, 0);
      for (const s of [-1, 1]) k.in(0, 0.465, 0.01, () => k.b(0.36, 0.024, 0.42, grn, s * 0.17, -0.012, 0), { rz: -s * 0.675 }); k.r(0.05, 0.026, 0.43, '#0b8a48', 0, 0.455, 0.01, 0.006).r(0.055, 0.12, 0.055, '#c98565', 0.13, 0.38, -0.1, 0.005);
      k.shop(-0.13, 0.055, 0.18, 0.2, 0.125, 3, LIT, grn).door(0.07, 0.03, 0.18, 0.1, 0.155, grn, LIT).w(0.19, 0.08, 0.18, 0.055, 0.09, LIT, grn, 0.012).awn(0, 0.2, 0.18, 0.5, 0.075, 0.04, 10, grn);
      k.sign(S.fora, 0.31, 0.12, 0, 0.245, 0.265, { lean: 0.3 });
    });
    // a red basket, bigger than the car next to it
    k.in(0.29, 0.03, -0.06, () => { k.fr(0.2, 0.14, 0.13, 0.26, 0.19, red, 0, 0, 0).b(0.275, 0.022, 0.205, '#ff6a5a', 0, 0.125, 0).b(0.23, 0.004, 0.16, '#a82a20', 0, 0.146, 0); for (let i = 0; i < 4; i++) k.b(0.014, 0.075, 0.004, '#ffb3aa', -0.075 + i * 0.05, 0.035, 0.088); k.arc(0.115, 0.01, INK, 0, 0.14, 0, 0, PI, 8, 5).s(0.055, '#5fae4b', -0.055, 0.18, 0.02, 0.9, 8, 5).in(0.03, 0.14, 0.03, () => k.l([[0.03, 0], [0.03, 0.11], [0, 0.15]], ['#fff', '#6fb4e0'], 0, 0, 0, 4)).s(0.034, '#ffb02e', 0.085, 0.17, 0.03, 1, 7, 4).in(0.05, 0.15, -0.04, () => k.l([[0.02, 0], [0.024, 0.13], [0, 0.16]], '#e2a65a', 0, 0, 0, 7), { rz: -0.4 }); }, { ry: -0.25 });
    k.car(0.2, 0.25, '#e9ecec', PI).man(-0.05, 0.14, red).tree(-0.38, 0.2, 0.95).bush(-0.29, 0.25).bush(-0.2, 0.29, 0.8, '#8cc267').tree(0.36, -0.3, 0.9);
  },
  silpo: (k, o = {}) => {
    const [org] = C.silpo; k.plate(); const h = floors(k, o, 0, -0.17, 0.7, 0.36, org);
    k.in(0, h, -0.17, () => {
      // a market hall: a barrel roof with a glass arch in front
      const A = (r, q, y0 = 0) => Array.from({ length: 13 }, (_, i) => [-Math.cos((i / 12) * PI) * r, y0 + Math.sin((i / 12) * PI) * q]);
      k.r(0.68, 0.16, 0.34, TRIM, 0, 0.03, 0, 0.008).e(A(0.35, 0.3), 0.35, org, 0, 0.18, 0).e(A(0.3, 0.255), 0.006, TRIM, 0, 0.18, 0.176).face(A(0.275, 0.23).map(([x, y]) => V(x, 0.185 + y, 0.181)), LIT, V(0, 0, 1));
      for (const x of [-0.165, -0.055, 0.055, 0.165]) k.b(0.014, 0.25 - Math.abs(x) * 0.42, 0.012, TRIM, x, 0.18, 0.184); for (const z of [-0.1, 0, 0.1]) k.r(0.13, 0.04, 0.05, TRIM, 0, 0.468, z, 0.006);
      for (const s of [-1, 1]) k.r(0.05, 0.27, 0.05, org, s * 0.355, 0.03, 0.17, 0.008).s(0.034, TRIM, s * 0.355, 0.325, 0.17, 1, 8, 5);
      k.door(0, 0.03, 0.17, 0.13, 0.14, org, LIT).sign(S.silpo, 0.38, 0.12, 0, 0.19, 0.225, { lean: 0.35 });
    });
    const stall = (x, z, a, fr) => k.in(x, 0.03, z, () => { k.fr(0.22, 0.07, 0.07, 0.22, 0.11, WOOD, 0, 0, 0).awn(0, 0.175, -0.05, 0.24, 0.13, 0.04, 6, a); for (const s of [-1, 1]) k.b(0.01, 0.19, 0.01, TRIM, s * 0.11, 0, -0.045).b(0.008, 0.16, 0.008, TRIM, s * 0.112, 0, 0.07); fr.forEach((c, i) => { for (let j = 0; j < 2; j++) k.s(0.025, c, -0.078 + i * 0.052, 0.082, 0.012 + j * 0.034, 0.9, 5, 3); }); });
    stall(-0.25, 0.14, org, ['#e8453c', '#7bbf4a', '#ffb02e', '#8a4fa3']); stall(0.25, 0.14, '#3f9a57', ['#ffcf3f', '#ef6a3a', '#5fae4b', '#e8453c']);
    k.man(-0.03, 0.13, org).man(0.06, 0.24, '#4b6ea8').man(-0.27, 0.27, '#6b4bb8').in(0.3, 0.03, 0.3, () => k.fr(0.07, 0.05, 0.04, 0.085, 0.065, WOOD).s(0.026, '#ffb02e', -0.014, 0.05, 0, 0.8, 6, 4).s(0.026, '#ffb02e', 0.02, 0.05, 0.005, 0.8, 6, 4)).bush(-0.38, 0.29).bush(0.39, 0.23, 0.8);
  },
  budmen: (k, o = {}) => {
    const [grn] = C.budmen, brick = '#c8694a'; k.plate('#d9d2c2'); const h = floors(k, o, -0.13, -0.13, 0.5, 0.4, grn);
    k.in(-0.13, h, -0.13, () => {
      // the store itself has the shape of a house
      const H = (w, y, t) => [[-w, 0], [w, 0], [w, y], [0, t], [-w, y]]; k.e(H(0.255, 0.27, 0.49), 0.38, grn, 0, 0.03, 0).e(H(0.205, 0.245, 0.422), 0.012, TRIM, 0, 0.03, 0.19);
      k.w(0, 0.335, 0.196, 0.09, 0.06, LIT, grn, 0.012).door(0, 0.03, 0.196, 0.16, 0.14, grn, LIT).shop(-0.145, 0.055, 0.196, 0.07, 0.1, 1, LIT, grn).shop(0.145, 0.055, 0.196, 0.07, 0.1, 1, LIT, grn);
      for (const z of [-0.09, 0.05]) for (const s of [-1, 1]) k.in(s * 0.14, 0.41, z, () => k.r(0.12, 0.012, 0.09, TRIM, 0, 0, 0, 0.004).q(0.095, 0.07, '#a9dcea', 0, 0.013, 0, true), { rz: -s * 0.712 });
      k.sign(S.budmen, 0.46, 0.115, 0, 0.19, 0.25, { lean: 0.35 });
    });
    // the yard: bricks, planks, bags, a ladder and a tin of paint
    k.in(0.28, 0.03, -0.22, () => { k.b(0.22, 0.02, 0.15, WOOD); for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) k.r(0.05, 0.04, 0.13, (i + j) % 3 ? brick : '#d97f5c', -0.078 + i * 0.052, 0.02 + j * 0.043, 0, 0.005); });
    k.in(0.28, 0.03, -0.02, () => { for (const x of [-0.09, 0.09]) k.b(0.02, 0.02, 0.1, BARK, x, 0, 0); for (let j = 0; j < 3; j++) for (let i = 0; i < 4 - j; i++) k.b(0.26, 0.022, 0.028, (i + j) % 2 ? '#d9a868' : '#c8924f', (i % 2) * 0.012, 0.02 + j * 0.024, -0.042 + i * 0.03 + j * 0.014); });
    k.in(0.21, 0.03, 0.2, () => { k.l([[0.06, 0], [0.06, 0.1], [0.066, 0.1], [0.066, 0.112], [0.056, 0.112], [0.054, 0.1], [0, 0.1]], [TRIM, IRON, IRON, IRON, '#ffb02e', '#ffb02e'], 0, 0, 0, 12).l([[0.0615, 0.03], [0.0615, 0.075]], grn, 0, 0, 0, 12).arc(0.062, 0.004, IRON, 0, 0.09, 0, 0, PI, 7, 4); });
    for (const [y, a] of [[0, 0.1], [0.034, -0.15], [0.068, 0.05]]) k.in(0.35, 0.03 + y, 0.17, () => k.r(0.11, 0.032, 0.07, y === 0.034 ? '#cfd3d6' : '#e9e4d8', 0, 0, 0, 0.012).b(0.03, 0.033, 0.072, grn), { ry: a });
    k.man(-0.05, 0.17, '#f2a03a').c(0.02, 0.012, '#ffd23f', -0.05, 0.132, 0.17, 0.6, 7).tree(-0.385, 0.17, 0.85).bush(-0.3, 0.24).box(-0.24, 0.03, 0.15, 0.06, 0.05, 0.05, grn);
  },
  jysk: (k, o = {}) => {
    const [navy] = C.jysk; k.plate(); const h = floors(k, o, 0, -0.15, 0.76, 0.38, navy);
    k.in(0, h, -0.15, () => {
      k.block(0.76, 0.22, 0.38, navy, 0, 0.03, 0, TRIM, '#bcb7ab').shop(-0.21, 0.05, 0.19, 0.28, 0.12, 4).door(0.02, 0.03, 0.19, 0.12, 0.145, TRIM, LIT).shop(0.23, 0.05, 0.19, 0.22, 0.12, 3).r(0.2, 0.016, 0.08, TRIM, 0.02, 0.185, 0.23, 0.005);
      // the thing on the roof: a made bed
      k.in(0.1, 0.255, -0.02, () => { for (const x of [-0.19, 0.19]) for (const z of [-0.12, 0.12]) k.b(0.022, 0.05, 0.022, BARK, x, 0, z); k.r(0.42, 0.04, 0.28, WOOD, 0, 0.035, 0, 0.008).r(0.035, 0.2, 0.29, WOOD, 0.215, 0.02, 0, 0.012).r(0.4, 0.06, 0.26, '#ffffff', -0.01, 0.07, 0, 0.022).r(0.27, 0.045, 0.285, '#6d9bd8', -0.085, 0.095, 0, 0.018).r(0.05, 0.05, 0.288, '#dbe8f8', 0.065, 0.095, 0, 0.014); for (const z of [-0.068, 0.068]) k.in(0.15, 0.12, z, () => k.r(0.08, 0.045, 0.11, z > 0 ? '#ffd36b' : TRIM, 0, 0, 0, 0.018), { rz: 0.35 }); }, { ry: 0.12 });
      k.in(-0.27, 0.255, -0.08, () => k.c(0.05, 0.012, WOOD, 0, 0.09, 0, 1, 10).c(0.03, 0.09, WOOD, 0, 0, 0, 0.6, 7).c(0.01, 0.06, GOLD, 0, 0.1, 0, 1, 5).l([[0.05, 0], [0.028, 0.06], [0, 0.06]], LIT, 0, 0.15, 0, 9));
      k.sign(S.jysk, 0.3, 0.115, -0.21, 0.25, 0.21, { lean: 0.5 });
    });
    k.in(0.27, 0.03, 0.19, () => { k.r(0.15, 0.035, 0.08, '#e8b84f', 0, 0.02, 0, 0.012).r(0.15, 0.09, 0.03, '#e8b84f', 0, 0.02, -0.04, 0.012); for (const s of [-1, 1]) k.r(0.028, 0.065, 0.085, '#d9a43a', s * 0.075, 0.012, 0, 0.01); }, { ry: -0.3 }).c(0.035, 0.01, WOOD, 0.17, 0.075, 0.24, 1, 9).c(0.008, 0.045, BARK, 0.17, 0.03, 0.24, 1, 5);
    k.man(0.03, 0.15, '#c4503c').box(0.03, 0.03, 0.2, 0.04, 0.07, 0.03, TRIM, navy).car(-0.2, 0.23, '#b9d3e6', 0).tree(-0.385, 0.11, 0.85).bush(0.385, 0.12).bush(0.37, 0.3, 0.8, '#8cc267').bush(-0.37, 0.3, 0.9);
  },
  epicentr: (k, o = {}) => {
    const [blue, org] = C.epicentr; k.plate(ROAD); const h = floors(k, o, -0.02, -0.16, 0.8, 0.4, blue);
    k.in(-0.02, h, -0.16, () => {
      // a hall with striped walls and an orange arch
      k.block(0.8, 0.32, 0.4, blue, 0, 0.03, 0, TRIM, '#b7bfc9'); for (let i = 0; i < 8; i++) if (i < 3 || i > 4) k.b(0.045, 0.27, 0.012, TRIM, -0.35 + i * 0.1, 0.04, 0.2);
      const A = (r, q) => [[-r, 0], ...Array.from({ length: 9 }, (_, i) => [-Math.cos((i / 8) * PI) * r, 0.12 + Math.sin((i / 8) * PI) * q]), [r, 0]]; k.e(A(0.15, 0.13), 0.13, org, 0, 0.03, 0.22).face(A(0.11, 0.095).map(([x, y]) => V(x, 0.03 + y, 0.286)), LIT, V(0, 0, 1)); for (const x of [-0.055, 0, 0.055]) k.b(0.01, 0.2, 0.01, TRIM, x, 0.03, 0.288); k.b(0.21, 0.012, 0.01, TRIM, 0, 0.145, 0.288);
      for (const x of [-0.3, -0.19]) k.r(0.075, 0.03, 0.2, '#cfe6ef', x, 0.352, -0.03, 0.006);
      k.sign(S.epicentr, 0.58, 0.12, -0.05, 0.345, 0.21, { lean: 0.5 });
      // a tower crane builds one more hall
      k.in(0.27, 0.35, -0.06, () => { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.b(0.01, 0.34, 0.01, '#ffc42e', a * 0.024, 0, b * 0.024); for (let i = 0; i < 5; i++) k.bar(-0.024, i * 0.066, 0.024, i * 0.066 + 0.066, 0.024, 0.008, '#ffc42e').b(0.056, 0.008, 0.056, '#e8a81c', 0, i * 0.066 + 0.066, 0); k.r(0.06, 0.05, 0.06, org, 0, 0.34, 0, 0.006).fr(0.03, 0.03, 0.09, 0.008, 0.008, '#ffc42e', 0, 0.39, 0).b(0.52, 0.018, 0.024, '#ffc42e', -0.19, 0.375, 0).b(0.15, 0.018, 0.024, '#ffc42e', 0.09, 0.375, 0).r(0.05, 0.055, 0.045, SLATE, 0.14, 0.33, 0, 0.005).bar(0, 0.475, -0.4, 0.395, 0, 0.006, INK).bar(0, 0.475, 0.15, 0.395, 0, 0.006, INK).b(0.005, 0.12, 0.005, INK, -0.38, 0.255, 0).r(0.09, 0.03, 0.05, '#c8694a', -0.38, 0.22, 0, 0.004); }, { ry: 0.35 });
    });
    k.in(0.3, 0.03, 0.17, () => { for (let j = 0; j < 3; j++) for (let i = 0; i < 4 - j; i++) k.in(0, 0.022 + j * 0.036, -0.06 + i * 0.042 + j * 0.021, () => k.c(0.021, 0.19, '#c8924f', 0, -0.095, 0, 1, 7).c(0.0185, 0.193, '#f0cf98', 0, -0.0965, 0, 1, 7), { rz: PI / 2 }); });
    k.car(-0.3, 0.24, org, PI / 2).car(-0.15, 0.25, '#e9ecec', PI / 2); for (const x of [-0.375, -0.225, -0.075]) k.q(0.008, 0.17, '#f4efe2', x, 0.0315, 0.25, true); k.man(0.05, 0.22, blue).box(0.09, 0.03, 0.23, 0.05, 0.045, 0.045, blue).tree(0.38, 0.3, 0.7).bush(0.13, 0.32, 0.7);
  },
  foxtrot: (k, o = {}) => {
    const [org] = C.foxtrot; k.plate(); const h = floors(k, o, -0.05, -0.14, 0.58, 0.38, org);
    k.in(-0.05, h, -0.14, () => {
      // the shop is a fox: ears on the roof, a tail behind the corner
      k.r(0.56, 0.32, 0.36, org, 0, 0.03, 0, 0.025);
      for (const s of [-1, 1]) k.in(s * 0.19, 0.335, 0.08, () => k.e([[-0.11, 0], [0.11, 0], [s * 0.045, 0.27]], 0.09, org).e([[-0.066, 0.03], [0.066, 0.03], [s * 0.03, 0.2]], 0.01, TRIM, 0, 0, 0.046).e([[s * 0.045 - 0.04, 0.2], [s * 0.045 + 0.023, 0.2], [s * 0.045, 0.274]], 0.096, INK), { rx: -0.3 });
      k.shop(-0.15, 0.055, 0.18, 0.2, 0.125, 3).shop(0.17, 0.055, 0.18, 0.16, 0.125, 2).door(0.02, 0.03, 0.18, 0.1, 0.15, INK, LIT).r(0.54, 0.016, 0.07, TRIM, 0, 0.198, 0.21, 0.005);
      k.sign(S.foxtrot, 0.5, 0.105, 0, 0.235, 0.215, { lean: 0.3 }).ac(-0.02, 0.362, -0.06, 1);
      k.in(0.3, 0.03, -0.02, () => { [[0.0, 0.05, 0.05], [0.055, 0.1, 0.066], [0.09, 0.18, 0.076], [0.09, 0.27, 0.072], [0.06, 0.345, 0.055], [0.03, 0.4, 0.034]].forEach(([x, y, r], i) => k.s(r, i > 3 ? TRIM : org, x, y, 0, 1.15, 9, 5)); });
    });
    k.in(-0.27, 0.03, 0.18, () => k.r(0.13, 0.15, 0.11, TRIM, 0, 0, 0, 0.01).b(0.11, 0.022, 0.004, '#cfd8dc', 0, 0.12, 0.055).q(0.02, 0.014, '#54c8ff', 0.035, 0.124, 0.058).in(0, 0.065, 0.055, () => k.l([[0.046, 0], [0.046, 0.01], [0.034, 0.01]], [IRON, IRON], 0, 0, 0, 12).c(0.034, 0.006, '#54a9d6', 0, 0, 0, 1, 12), { rx: PI / 2 }), { ry: 0.2 });
    k.in(0.27, 0.03, 0.2, () => k.r(0.1, 0.17, 0.09, '#cfd8dc', 0, 0, 0, 0.008).b(0.102, 0.004, 0.092, INK, 0, 0.105, 0).b(0.008, 0.045, 0.01, INK, -0.035, 0.05, 0.048).b(0.008, 0.03, 0.01, INK, -0.035, 0.12, 0.048), { ry: -0.3 });
    k.man(-0.03, 0.15, INK).man(0.06, 0.24, org).tree(0.37, 0.05, 0.8).bush(-0.37, 0.12).bush(-0.37, 0.29, 0.9, '#8cc267').bush(0.37, 0.28).tree(-0.385, -0.28, 0.9);
  },
  comfy: (k, o = {}) => {
    const [grn, org] = C.comfy; k.plate(); const h = floors(k, o, -0.02, -0.13, 0.54, 0.36, grn);
    k.in(-0.02, h, -0.13, () => {
      // the shop listens to music
      k.r(0.52, 0.34, 0.36, TRIM, 0, 0.03, 0, 0.05).r(0.53, 0.1, 0.37, grn, 0, 0.21, 0, 0.012).arc(0.3, 0.026, INK, 0, 0.24, 0, 0, PI, 16, 8).arc(0.29, 0.03, grn, 0, 0.25, 0, PI * 0.32, PI * 0.68, 7, 8);
      for (const s of [-1, 1]) k.in(s * 0.27, 0.19, 0, () => k.l([[0.11, 0], [0.125, 0.02], [0.125, 0.045], [0.09, 0.075], [0, 0.08]], [org, INK, INK, grn], 0, 0, 0, 14).c(0.045, 0.084, org, 0, 0, 0, 1, 10), { rz: -s * PI / 2 });
      k.shop(-0.12, 0.055, 0.18, 0.18, 0.12, 2, LIT, grn).door(0.07, 0.03, 0.18, 0.12, 0.145, org, LIT).sign(S.comfy, 0.37, 0.12, 0, 0.205, 0.235, { lean: 0.35 });
      k.r(0.22, 0.02, 0.16, '#d8dcd4', 0, 0.37, -0.02, 0.006).ac(0, 0.39, -0.03, 1);
    });
    k.in(0.26, 0.03, 0.19, () => k.r(0.17, 0.1, 0.02, INK, 0, 0.035, 0, 0.006).q(0.152, 0.082, '#59c4f0', 0, 0.044, 0.0105).q(0.06, 0.05, org, -0.03, 0.05, 0.012).q(0.05, 0.03, LIT, 0.04, 0.06, 0.012).b(0.07, 0.035, 0.03, INK), { ry: -0.35 });
    k.in(-0.28, 0.03, 0.19, () => k.c(0.06, 0.028, INK, 0, 0, 0, 1, 14).c(0.045, 0.031, grn, 0, 0, 0, 1, 12).c(0.016, 0.04, TRIM, 0, 0, 0.012, 1, 8)).in(-0.17, 0.03, 0.24, () => k.c(0.028, 0.03, org, 0, 0, 0, 0.9, 9).c(0.022, 0.065, '#cfd8dc', 0, 0.03, 0, 1.2, 9).c(0.028, 0.01, INK, 0, 0.095, 0, 0.8, 9));
    k.man(0.05, 0.16, grn).tree(-0.38, 0.05, 0.8).bush(-0.37, 0.29).tree(0.37, -0.27, 0.95).bush(0.385, 0.29, 0.9, '#8cc267').bush(0.09, 0.31, 0.7);
  },
  oschad: (k, o = {}) => {
    const [grn, gold] = C.oschad, ST = '#f1e6cd'; k.plate('#d8cdb6'); const h = floors(k, o, 0, -0.13, 0.74, 0.4, grn);
    k.in(0, h, 0, () => {
      for (let i = 0; i < 3; i++) k.b(0.72 - i * 0.03, 0.02, 0.46 - i * 0.045, i % 2 ? '#e4d8bf' : ST, 0, 0.03 + i * 0.02, -0.1 - i * 0.012);
      k.r(0.64, 0.27, 0.28, '#e2d3b2', 0, 0.09, -0.19, 0.006); for (const x of [-0.24, -0.12, 0.12, 0.24]) k.w(x, 0.14, -0.05, 0.055, 0.13, LIT, gold, 0.01, 0.012); k.door(0, 0.09, -0.05, 0.1, 0.18, gold, LIT);
      // six columns carry a pediment with a golden coin
      for (let i = 0; i < 6; i++) k.l([[0.032, 0], [0.024, 0.02], [0.02, 0.23], [0.034, 0.26]], TRIM, -0.275 + i * 0.11, 0.09, 0.045, 8);
      k.r(0.68, 0.055, 0.4, TRIM, 0, 0.35, -0.12, 0.006).b(0.69, 0.012, 0.41, gold, 0, 0.395, -0.12).e([[-0.35, 0], [0.35, 0], [0, 0.17]], 0.41, grn, 0, 0.405, -0.12).e([[-0.27, 0.015], [0.27, 0.015], [0, 0.142]], 0.012, ST, 0, 0.405, 0.086);
      k.in(0, 0.462, 0.092, () => k.c(0.042, 0.016, gold, 0, 0, 0, 1, 14).c(0.028, 0.019, '#fff0b8', 0, 0, 0, 1, 10), { rx: PI / 2 });
      for (const [x, y] of [[-0.35, 0.41], [0.35, 0.41], [0, 0.575]]) k.c(0.028, 0.03, gold, x, y, 0.05, 0.7, 7).s(0.022, gold, x, y + 0.045, 0.05, 1, 7, 4);
      k.sign(S.oschad, 0.62, 0.1, 0, 0.33, 0.14, { lean: 0.35 });
    });
    for (const s of [-1, 1]) k.c(0.035, 0.04, grn, s * 0.36, 0.03, 0.19, 1.15, 8).s(0.05, PINE, s * 0.36, 0.11, 0.19, 1, 8, 5).lamp(s * 0.22, 0.2, 0.17).bush(s * 0.38, 0.3, 0.9);
    k.b(0.12, 0.006, 0.19, grn, 0, 0.03, 0.24).man(-0.06, 0.24, '#4b6ea8').man(0.07, 0.29, INK).in(0.28, 0.03, 0.28, () => { for (let i = 0; i < 4; i++) k.c(0.035, 0.014, i % 2 ? gold : '#f6d684', (i % 2) * 0.006, i * 0.0145, 0, 1, 10); });
  },
  mono: (k, o = {}) => {
    const [blk] = C.mono, deep = '#363a46', pink = '#ff7d8e'; k.plate('#d5d0ca'); const h = floors(k, o, -0.03, -0.14, 0.4, 0.34, blk);
    k.in(-0.03, h, -0.14, () => {
      // a black tower that turns out to be a cat
      k.r(0.4, 0.14, 0.34, deep, 0, 0.03, 0, 0.01).r(0.33, 0.5, 0.28, blk, 0, 0.17, 0, 0.03);
      for (const s of [-1, 1]) k.in(s * 0.105, 0.66, 0.05, () => k.e([[-0.06, 0], [0.06, 0], [s * 0.025, 0.13]], 0.055, blk, 0, 0, 0).e([[-0.032, 0.012], [0.032, 0.012], [s * 0.014, 0.085]], 0.006, pink, 0, 0, 0.029), { rx: -0.12 });
      for (const s of [-1, 1]) k.in(s * 0.075, 0.575, 0.14, () => k.c(0.036, 0.008, LIT, 0, 0, 0, 1, 12).b(0.012, 0.011, 0.05, INK), { rx: PI / 2 }); k.e([[-0.016, 0.018], [0.016, 0.018], [0, 0]], 0.012, pink, 0, 0.515, 0.142);
      for (const s of [-1, 1]) for (const y of [0.52, 0.538]) k.b(0.065, 0.005, 0.005, TRIM, s * 0.105, y, 0.143);
      for (const y of [0.33, 0.415]) for (let i = 0; i < 4; i++) k.w(-0.114 + i * 0.076, y, 0.14, 0.046, 0.05, (i + (y > 0.4)) % 3 ? LIT : GLASS, deep, 0.008, 0.01);
      k.shop(-0.1, 0.05, 0.17, 0.14, 0.095, 2, LIT, IRON).door(0.07, 0.03, 0.17, 0.12, 0.115, TRIM, LIT).sign(S.mono, 0.4, 0.105, 0, 0.175, 0.19, { lean: 0.3 });
      [[0.2, 0.04, 0.035], [0.255, 0.05, 0.035], [0.3, 0.1, 0.033], [0.315, 0.165, 0.031], [0.3, 0.23, 0.029], [0.27, 0.275, 0.026]].forEach(([x, y, r]) => k.s(r, blk, x, y + 0.02, -0.02, 1.2, 8, 5));
    });
    // a bank card stands by the door
    k.in(-0.31, 0.03, 0.12, () => k.r(0.2, 0.13, 0.014, blk, 0, 0, 0, 0.005).b(0.034, 0.026, 0.004, GOLD, -0.06, 0.07, 0.007).b(0.15, 0.007, 0.003, IRON, 0, 0.035, 0.007).c(0.014, 0.003, pink, 0.07, 0.1, 0.0, 1, 8), { ry: 0.35, rx: -0.2 });
    k.in(0.21, 0.03, 0.2, () => { for (let i = 0; i < 3; i++) k.c(0.04, 0.016, i % 2 ? GOLD : '#f6d684', (i % 2) * 0.007, i * 0.0165, 0, 1, 10); k.l([[0.032, 0], [0.036, 0.035], [0.022, 0.075]], blk, 0, 0.05, 0, 8, true).s(0.03, blk, 0, 0.14, 0.004, 0.9, 8, 5); for (const s of [-1, 1]) k.e([[-0.012, 0], [0.012, 0], [0, 0.026]], 0.012, blk, s * 0.017, 0.158, 0); });
    k.man(0.06, 0.14, pink).man(-0.06, 0.24, '#4b6ea8').tree(0.36, 0.12, 0.85).bush(-0.35, 0.27).bush(0.34, 0.29, 0.9, '#8cc267').tree(-0.36, -0.2, 1.05);
  },
  privat: (k, o = {}) => {
    const [grn, blk] = C.privat, sea = '#8fcbd6'; k.plate(); const h = floors(k, o, -0.04, -0.14, 0.62, 0.36, grn);
    k.in(-0.04, h, -0.14, () => {
      // shifted blocks: black foot, glass office, green top
      k.r(0.62, 0.17, 0.36, blk, 0, 0.03, 0, 0.01).b(0.63, 0.012, 0.37, grn, 0, 0.19, 0); k.r(0.42, 0.2, 0.3, sea, -0.06, 0.2, -0.02, 0.008); for (let i = 0; i < 6; i++) k.b(0.01, 0.2, 0.008, TRIM, -0.252 + i * 0.077, 0.2, 0.133); for (const y of [0.262, 0.33]) k.b(0.425, 0.008, 0.305, TRIM, -0.06, y, -0.02); for (const [i, y] of [[0, 0.272], [2, 0.208], [3, 0.338], [4, 0.272]]) k.q(0.064, 0.05, LIT, -0.2135 + i * 0.077, y, 0.134);
      k.r(0.34, 0.16, 0.34, grn, 0.06, 0.4, -0.01, 0.02).q(0.28, 0.28, '#96cf3f', 0.06, 0.5605, -0.01, true).w(-0.03, 0.44, 0.16, 0.1, 0.07, LIT, TRIM).w(0.13, 0.44, 0.16, 0.1, 0.07, LIT, TRIM).ac(0.02, 0.56, -0.07);
      k.r(0.17, 0.02, 0.28, '#7f8a6a', 0.225, 0.2, 0, 0.004); for (const z of [-0.08, 0.04]) k.bush(0.23, z, 1, LEAF, 0.21);
      k.shop(-0.18, 0.05, 0.18, 0.2, 0.11, 3, LIT, grn).door(0.02, 0.03, 0.18, 0.12, 0.13, TRIM, LIT).sign(S.privat, 0.58, 0.105, 0, 0.2, 0.2, { lean: 0.45 });
    });
    // a cash machine as big as a kiosk
    k.in(0.29, 0.03, 0.09, () => k.r(0.15, 0.24, 0.12, grn, 0, 0, 0, 0.014).r(0.12, 0.08, 0.01, blk, 0, 0.12, 0.058, 0.004).q(0.095, 0.055, '#8fe0ff', 0, 0.132, 0.069).b(0.1, 0.014, 0.05, TRIM, 0, 0.085, 0.075).b(0.075, 0.008, 0.004, blk, 0, 0.05, 0.061).in(0, 0.048, 0.085, () => k.b(0.06, 0.004, 0.06, '#7fc48f'), { rx: 0.5 }), { ry: -0.25 });
    k.man(0.2, 0.22, '#c4503c').man(-0.03, 0.17, blk).in(-0.24, 0.03, 0.2, () => k.r(0.16, 0.02, 0.05, WOOD, 0, 0.03, 0, 0.005).b(0.012, 0.03, 0.04, INK, -0.06).b(0.012, 0.03, 0.04, INK, 0.06)).tree(-0.375, 0.13, 0.95).bush(-0.37, 0.28).bush(-0.12, 0.3, 0.8, '#8cc267').tree(0.375, -0.2, 1).bush(0.37, 0.28, 0.9);
  },
  bukovel: (k, o = {}) => {
    const [red] = C.bukovel, SN = '#fbfdff', SH = '#dfeaf3', LOG = '#a86a3c', LOG2 = '#8a5230'; k.plate(SN); const h = floors(k, o, -0.13, -0.05, 0.46, 0.34, red);
    // the slope behind the chalet, with a run and a lift over it
    k.ao = false; k.hull([[V(-0.1, 0.02, -0.36), V(0.43, 0.02, -0.36), V(0.43, 0.02, 0.14), V(0.1, 0.02, 0.14)], [V(-0.1, 0.02, -0.36), V(0.43, 0.02, -0.36), V(0.4, 0.42, -0.35), V(0.2, 0.36, -0.35)], [V(0.43, 0.02, -0.36), V(0.43, 0.02, 0.14), V(0.4, 0.42, -0.35)], [V(-0.1, 0.02, -0.36), V(0.1, 0.02, 0.14), V(0.2, 0.36, -0.35)], [V(0.1, 0.02, 0.14), V(0.43, 0.02, 0.14), V(0.4, 0.42, -0.35), V(0.2, 0.36, -0.35)]], SH); k.ao = true;
    k.in(-0.13, h, -0.06, () => {
      k.r(0.4, 0.1, 0.32, STONE, 0, 0.03, 0, 0.01); for (let i = 0; i < 4; i++) k.r(0.4, 0.042, 0.32, i % 2 ? LOG : LOG2, 0, 0.13 + i * 0.042, 0, 0.008); k.e([[-0.2, 0], [0.2, 0], [0, 0.23]], 0.3, LOG, 0, 0.298, 0);
      for (const s of [-1, 1]) k.in(0, 0.555, 0.02, () => k.b(0.36, 0.022, 0.42, LOG2, s * 0.17, -0.02, 0).r(0.355, 0.034, 0.41, SN, s * 0.168, 0, 0, 0.012), { rz: -s * 0.855 }); k.r(0.05, 0.035, 0.415, SN, 0, 0.553, 0.02, 0.014);
      k.r(0.06, 0.16, 0.06, STONE, 0.12, 0.42, -0.08, 0.008).r(0.075, 0.022, 0.075, SN, 0.12, 0.58, -0.08, 0.008);
      k.r(0.42, 0.014, 0.1, LOG2, 0, 0.19, 0.2, 0.004).b(0.42, 0.012, 0.012, LOG, 0, 0.25, 0.244); for (let i = 0; i < 9; i++) k.b(0.01, 0.05, 0.01, LOG, -0.2 + i * 0.05, 0.2, 0.244);
      k.w(-0.105, 0.215, 0.16, 0.07, 0.075, LIT, red).w(0.105, 0.215, 0.16, 0.07, 0.075, LIT, red).door(0, 0.204, 0.16, 0.07, 0.1, red, LIT).w(0, 0.375, 0.15, 0.085, 0.07, LIT, TRIM).shop(-0.1, 0.05, 0.16, 0.14, 0.075, 2, LIT, LOG2).door(0.08, 0.03, 0.16, 0.1, 0.11, LOG2, LIT);
      k.sign(S.bukovel, 0.4, 0.092, 0, 0.255, 0.262, { lean: 0.3 });
    });
    // the lift: two posts, a rope and chairs
    k.in(0.3, 0, 0, () => { for (const [y, z, t] of [[0.03, 0.18, 0.26], [0.3, -0.27, 0.26]]) k.c(0.014, t, SLATE, 0, y, z, 0.7, 6).r(0.15, 0.016, 0.022, red, 0, y + t, z, 0.004); const a = Math.atan2(0.27, 0.45); for (const x of [-0.065, 0.065]) k.in(x, 0.44, -0.045, () => k.b(0.005, 0.005, 0.53, INK), { rx: a }); for (const [x, t] of [[-0.065, 0.16], [0.065, 0.52], [-0.065, 0.85]]) { const z = 0.18 - t * 0.45, y = 0.305 + t * 0.27; k.b(0.005, 0.07, 0.005, INK, x, y - 0.07, z).r(0.075, 0.012, 0.035, red, x, y - 0.085, z, 0.003).b(0.075, 0.035, 0.008, red, x, y - 0.08, z - 0.016).s(0.014, SKIN, x, y - 0.035, z, 1, 5, 4).b(0.026, 0.034, 0.022, '#3f7fb8', x, y - 0.075, z); } });
    const pine = (x, z, s, y = 0.03) => { k.pine(x, z, s, PINE, y); for (let i = 0; i < 2; i++) k.c((0.052 - i * 0.012) * s, 0.055 * s, SN, x, y + (0.16 + i * 0.065) * s, z, 0, 7); };
    pine(-0.385, 0.16, 0.85); pine(-0.375, -0.25, 1.15); pine(0.4, 0.27, 0.9); pine(0.17, -0.27, 0.75, 0.2);
    k.in(0.1, 0.03, 0.27, () => { for (const s of [-1, 1]) k.b(0.012, 0.005, 0.14, red, s * 0.014, 0.002, 0); k.l([[0.02, 0], [0.026, 0.05], [0.012, 0.08]], [INK, '#ffb02e'], 0, 0.007, 0, 6).s(0.019, red, 0, 0.1, 0, 1, 6, 4); }, { ry: 0.7 });
    k.l([[0.04, 0], [0.032, 0.05], [0.02, 0.06]], SN, -0.27, 0.03, 0.27, 8, true).s(0.026, SN, -0.27, 0.105, 0.27, 1, 8, 5).s(0.015, SN, -0.27, 0.142, 0.27, 1, 6, 4).b(0.03, 0.005, 0.005, '#ef8a2a', -0.262, 0.14, 0.284).in(-0.05, 0.03, 0.26, () => { for (const s of [-1, 1]) k.in(s * 0.02, 0, 0, () => k.b(0.013, 0.15, 0.006, s > 0 ? red : '#3f7fb8'), { rz: s * 0.12 }); });
  },
  ukrposhta: (k, o = {}) => {
    const [yel, dark] = C.ukrposhta; k.plate(); const h = floors(k, o, -0.07, -0.14, 0.58, 0.34, yel);
    k.in(-0.07, h, -0.14, () => {
      k.r(0.56, 0.3, 0.32, yel, 0, 0.03, 0, 0.008).b(0.575, 0.05, 0.335, STONE, 0, 0.03, 0).b(0.6, 0.02, 0.36, TRIM, 0, 0.325, 0).b(0.57, 0.012, 0.33, TRIM, 0, 0.19, 0).fr(0.58, 0.34, 0.1, 0.4, 0.16, SLATE, 0, 0.345, 0);
      for (const x of [-0.21, -0.105, 0, 0.105, 0.21]) k.w(x, 0.215, 0.16, 0.05, 0.08, LIT, TRIM, 0.012, 0.014); k.shop(-0.16, 0.085, 0.16, 0.17, 0.085, 2).shop(0.16, 0.085, 0.16, 0.17, 0.085, 2).door(0, 0.03, 0.16, 0.09, 0.14, dark, LIT);
      // the thing on the roof: a letter
      k.in(0.02, 0.44, 0.0, () => k.r(0.34, 0.22, 0.035, '#fffdf6', 0, 0, 0, 0.008).e([[-0.165, 0.215], [0.165, 0.215], [0, 0.085]], 0.006, '#efe3c6', 0, 0, 0.0185).e([[-0.158, 0.2175], [0.158, 0.2175], [0, 0.1]], 0.006, yel, 0, 0, 0.02).s(0.026, RED, 0, 0.105, 0.022, 1, 10, 5), { rx: -0.32, ry: 0.12 });
      k.sign(S.ukrposhta, 0.46, 0.098, 0, 0.325, 0.185, { lean: 0.6 });
    });
    k.in(0.31, 0.03, 0.02, () => k.r(0.13, 0.15, 0.1, yel, 0, 0.06, 0, 0.012).e(Array.from({ length: 9 }, (_, i) => [-Math.cos((i / 8) * PI) * 0.065, Math.sin((i / 8) * PI) * 0.05]), 0.1, yel, 0, 0.205, 0).b(0.09, 0.014, 0.006, INK, 0, 0.17, 0.05).q(0.07, 0.045, TRIM, 0, 0.095, 0.051).b(0.03, 0.06, 0.03, INK));
    // the bicycle of a postman
    k.in(0.17, 0.03, 0.22, () => { for (const x of [-0.07, 0.07]) k.arc(0.04, 0.006, INK, x, 0.045, 0, 0, 2 * PI, 10, 4); k.bar(-0.07, 0.045, -0.02, 0.1, 0, 0.009, RED).bar(-0.02, 0.1, 0.055, 0.105, 0, 0.009, RED).bar(0.07, 0.045, 0.05, 0.125, 0, 0.009, RED).bar(-0.02, 0.1, 0.005, 0.045, 0, 0.009, RED).bar(0.005, 0.045, 0.055, 0.105, 0, 0.009, RED).b(0.035, 0.01, 0.02, INK, -0.025, 0.112, 0).b(0.008, 0.008, 0.06, INK, 0.05, 0.125, 0).r(0.055, 0.045, 0.07, yel, -0.085, 0.09, 0, 0.006); }, { ry: 0.3 });
    k.man(0.02, 0.17, dark).box(-0.24, 0.03, 0.13, 0.075, 0.055, 0.06, yel, KRAFT, 0.2).box(-0.23, 0.085, 0.13, 0.05, 0.04, 0.045, dark, '#e6bd88', -0.2).tree(-0.375, 0.2, 0.95).bush(-0.28, 0.27).bush(0.36, 0.28).tree(0.36, -0.22, 1.05).bush(0.0, 0.31, 0.75, '#8cc267');
  },
  uz: (k, o = {}) => {
    const [blue, yel] = C.uz, ST = '#f4e4c2', roof = '#5b7fa3'; k.plate('#cfc6b4'); const h = floors(k, o, -0.04, -0.2, 0.68, 0.28, blue);
    k.in(-0.04, h, -0.2, () => {
      k.r(0.66, 0.2, 0.24, ST, 0, 0.03, 0, 0.006).b(0.68, 0.016, 0.26, TRIM, 0, 0.23, 0).fr(0.66, 0.24, 0.07, 0.56, 0.06, roof, 0, 0.245, 0);
      // the hall with an arched window and the clock tower
      const A = (r, y) => [[-r, 0], ...Array.from({ length: 9 }, (_, i) => [-Math.cos((i / 8) * PI) * r, y + Math.sin((i / 8) * PI) * r]), [r, 0]]; k.r(0.26, 0.3, 0.29, TRIM, -0.06, 0.03, 0.01, 0.006).e(A(0.14, 0), 0.3, roof, -0.06, 0.33, 0.01).e(A(0.095, 0.12), 0.01, blue, -0.06, 0.13, 0.157).face(A(0.08, 0.115).map(([x, y]) => V(x - 0.06, 0.135 + y, 0.1635)), LIT, V(0, 0, 1)); for (const x of [-0.1, -0.06, -0.02]) k.b(0.008, 0.19 - Math.abs(x + 0.06) * 0.6, 0.008, TRIM, x, 0.135, 0.165); k.b(0.16, 0.008, 0.008, TRIM, -0.06, 0.225, 0.165);
      k.r(0.11, 0.48, 0.13, ST, 0.2, 0.03, 0.02, 0.006).b(0.13, 0.018, 0.15, TRIM, 0.2, 0.36, 0.02).b(0.13, 0.018, 0.15, TRIM, 0.2, 0.51, 0.02).fr(0.125, 0.145, 0.13, 0.012, 0.012, roof, 0.2, 0.528, 0.02).c(0.006, 0.06, GOLD, 0.2, 0.65, 0.02, 0.3, 5); k.in(0.2, 0.445, 0.086, () => k.c(0.044, 0.01, blue, 0, 0, 0, 1, 14).c(0.036, 0.013, '#fffdf2', 0, 0, 0, 1, 12).b(0.007, 0.015, 0.026, INK, 0, 0, -0.011).b(0.02, 0.015, 0.007, INK, 0.008, 0, 0), { rx: PI / 2 });
      for (const x of [-0.285, -0.225, 0.29]) k.w(x, 0.09, 0.12, 0.036, 0.09, LIT, TRIM, 0.009, 0.012); k.sign(S.uz, 0.62, 0.094, -0.0, 0.215, 0.2, { lean: 0.45 }).door(-0.06, 0.03, 0.155, 0.1, 0.085, blue, LIT);
    });
    // platform, rails and a fast blue train
    k.r(0.86, 0.022, 0.09, STONE, 0, 0.03, 0.055, 0.005).b(0.86, 0.004, 0.012, yel, 0, 0.0515, 0.09).q(0.86, 0.2, '#9b9184', 0, 0.0312, 0.225, true); for (let i = 0; i < 12; i++) k.b(0.03, 0.008, 0.17, BARK, -0.4 + i * 0.073, 0.031, 0.225); for (const z of [0.18, 0.27]) k.b(0.87, 0.012, 0.01, IRON, 0, 0.037, z);
    const wag = (x, l, nose) => { k.r(l, 0.125, 0.13, blue, x, 0.055, 0.225, 0.025).b(l * 0.98, 0.022, 0.134, yel, x, 0.082, 0.225).r(l * 0.9, 0.012, 0.09, '#dfe6ea', x, 0.178, 0.225, 0.004).b(l * 0.8, 0.02, 0.09, INK, x, 0.038, 0.225); const n = Math.round(l / 0.07); for (let i = 0; i < n; i++) k.q(0.042, 0.038, LIT, x - l / 2 + ((i + 0.5) * l) / n, 0.118, 0.2935); };
    wag(-0.255, 0.34); wag(0.1, 0.34); k.hull([[V(0.27, 0.055, 0.162), V(0.27, 0.055, 0.288), V(0.27, 0.175, 0.28), V(0.27, 0.175, 0.17)], [V(0.4, 0.055, 0.18), V(0.4, 0.055, 0.27), V(0.4, 0.085, 0.265), V(0.4, 0.085, 0.185)], [V(0.27, 0.055, 0.162), V(0.4, 0.055, 0.18), V(0.4, 0.085, 0.185), V(0.27, 0.175, 0.17)], [V(0.27, 0.055, 0.288), V(0.4, 0.055, 0.27), V(0.4, 0.085, 0.265), V(0.27, 0.175, 0.28)], [V(0.27, 0.175, 0.17), V(0.27, 0.175, 0.28), V(0.4, 0.085, 0.265), V(0.4, 0.085, 0.185)], [V(0.27, 0.055, 0.162), V(0.27, 0.055, 0.288), V(0.4, 0.055, 0.27), V(0.4, 0.055, 0.18)]], yel); k.face([V(0.29, 0.1655, 0.18), V(0.29, 0.1655, 0.27), V(0.35, 0.1245, 0.262), V(0.35, 0.1245, 0.188)], INK, V(1, 1, 0));
    k.man(-0.28, 0.055, RED, 0.052).man(0.02, 0.05, '#4f8f5b', 0.052).man(0.31, 0.055, '#a55bb5', 0.052).box(0.35, 0.052, 0.05, 0.03, 0.045, 0.025, INK, '#ef8a2a').lamp(-0.4, 0.05, 0.16).tree(0.39, -0.2, 0.95);
  },
  okko: (k, o = {}) => {
    const [grn, pine] = C.okko; k.plate(ROAD); const h = floors(k, o, -0.05, -0.27, 0.6, 0.17, grn);
    k.in(-0.05, h, -0.27, () => k.block(0.6, 0.2, 0.17, TRIM, 0, 0.03, 0, pine, '#b9c0b4').shop(-0.13, 0.055, 0.085, 0.28, 0.11, 4, LIT, pine).door(0.11, 0.03, 0.085, 0.1, 0.14, grn, LIT).ac(0.2, 0.236, 0));
    // the canopy: a wide light plane, lit from below, that floats over the pumps
    k.in(-0.05, 0, 0.06, () => {
      for (const x of [-0.2, 0.2]) { k.r(0.05, 0.36, 0.05, TRIM, x, 0.03, 0, 0.008).r(0.13, 0.018, 0.13, PAVE, x, 0.03, 0, 0.005); for (const z of [0.045]) k.r(0.07, 0.13, 0.045, TRIM, x, 0.045, z, 0.008).q(0.045, 0.035, '#8fe0ff', x, 0.125, z + 0.0235).q(0.05, 0.03, grn, x, 0.075, z + 0.0235).b(0.02, 0.012, 0.03, RED, x + 0.04, 0.1, z); }
      k.fr(0.62, 0.26, 0.022, 0.72, 0.36, LIT, 0, 0.375, 0).fr(0.72, 0.36, 0.055, 0.76, 0.4, grn, 0, 0.397, 0).b(0.78, 0.022, 0.42, grn, 0, 0.45, 0).b(0.7, 0.004, 0.34, '#e6eadd', 0, 0.47, 0); for (const x of [-0.24, -0.08, 0.08, 0.24]) k.in(x, 0.475, -0.03, () => k.r(0.13, 0.008, 0.2, '#2f4f86', 0, 0, 0, 0.003).b(0.004, 0.0095, 0.2, '#9fb7d8').b(0.13, 0.0095, 0.004, '#9fb7d8'), { rx: 0.18 });
      k.sign(S.okko, 0.4, 0.143, 0, 0.4, 0.25, { lean: 0.35, d: 0.03 });
    });
    k.r(0.11, 0.42, 0.045, pine, 0.375, 0.03, 0.12, 0.008).q(0.085, 0.07, grn, 0.375, 0.36, 0.1432); for (let i = 0; i < 4; i++) k.q(0.08, 0.036, i % 2 ? '#fff7d8' : LIT, 0.375, 0.12 + i * 0.056, 0.1432);
    k.car(-0.2, 0.245, RED, 0.05).car(0.12, 0.2, '#f0f3f2', PI).man(0.02, 0.13, grn).tree(0.375, -0.24, 0.95).bush(0.38, 0.27).bush(0.3, 0.32, 0.8, '#8cc267').c(0.04, 0.012, INK, 0.3, 0.03, 0.0, 1, 9);
  },
  kyivstar: (k, o = {}) => {
    const [blue] = C.kyivstar, deep = '#1670c4'; k.plate(); const h = floors(k, o, -0.1, -0.13, 0.52, 0.38, blue);
    k.in(-0.1, h, -0.13, () => {
      k.r(0.5, 0.24, 0.36, TRIM, 0, 0.03, 0, 0.05).r(0.52, 0.06, 0.38, blue, 0, 0.25, 0, 0.014).r(0.46, 0.012, 0.32, '#cfdbe6', 0, 0.31, 0, 0.004).shop(-0.12, 0.05, 0.18, 0.2, 0.135, 3, LIT, blue).door(0.07, 0.03, 0.18, 0.12, 0.16, blue, LIT);
      // the thing on the roof: a phone with a call coming in
      k.in(-0.1, 0.32, -0.04, () => k.r(0.17, 0.3, 0.03, INK, 0, 0, 0, 0.012).q(0.15, 0.27, blue, 0, 0.015, 0.0155).b(0.05, 0.01, 0.004, INK, 0, 0.272, 0.014).in(0, 0.175, 0.012, () => k.in(0, 0, 0, () => k.c(0.05, 0.006, '#dff1ff', 0, 0, 0, 1, 14), { rx: PI / 2 }).e([[-0.03, -0.034], [0.03, -0.034], [0.018, -0.008], [-0.018, -0.008]], 0.004, deep, 0, 0, 0.008).s(0.016, deep, 0, 0.01, 0.006, 1, 8, 4)).q(0.05, 0.026, '#46d17f', -0.036, 0.045, 0.017).q(0.05, 0.026, '#ff6b5e', 0.036, 0.045, 0.017), { rx: -0.14, ry: 0.2 });
      k.in(0.13, 0.32, -0.06, () => k.c(0.03, 0.05, SLATE, 0, 0, 0, 0.6, 7).in(0, 0.09, 0, () => k.l([[0.0, 0], [0.05, 0.014], [0.085, 0.045]], '#ffffff', 0, 0, 0, 12, true).l([[0.083, 0.046], [0.048, 0.016], [0, 0.002]].reverse(), '#ffffff', 0, 0.001, 0, 12).c(0.005, 0.07, RED, 0, 0, 0, 1, 5), { rx: 0.8, ry: 0.5 }));
      k.sign(S.kyivstar, 0.44, 0.1, 0, 0.25, 0.21, { lean: 0.4 });
    });
    // the mast
    k.in(0.3, 0.03, -0.1, () => { for (let i = 0; i < 5; i++) { const w = 0.075 - i * 0.012, w2 = w - 0.012, y = i * 0.13; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.fr(0.011, 0.011, 0.13, 0.011, 0.011, i % 2 ? '#fff' : RED, a * w, y, b * w, -a * 0.012, -b * 0.012); k.bar(-w, y, w2, y + 0.13, w, 0.007, i % 2 ? '#fff' : RED).bar(w, y, -w2, y + 0.13, w - 0.006, 0.007, i % 2 ? '#fff' : RED).b(w2 * 2, 0.008, w2 * 2, SLATE, 0, y + 0.126, 0); } k.c(0.007, 0.12, IRON, 0, 0.65, 0, 0.5, 5).s(0.018, RED, 0, 0.775, 0, 1, 7, 4); for (const a of [0, 2.1, 4.2]) k.in(0, 0.56, 0, () => k.r(0.028, 0.1, 0.018, TRIM, 0, 0, 0.05, 0.004), { ry: a }); });
    k.man(-0.05, 0.16, blue).man(0.06, 0.24, '#e0b13f').r(0.13, 0.05, 0.08, deep, 0.31, 0.03, 0.06, 0.008).tree(-0.38, 0.17, 0.95).bush(-0.29, 0.24).bush(0.36, 0.2).bush(0.27, 0.27, 0.9, '#8cc267').lamp(-0.18, 0.27, 0.16);
  },
  yasno: (k, o = {}) => {
    const [yel, grey] = C.yasno; k.plate(); const h = floors(k, o, -0.07, -0.14, 0.58, 0.36, yel);
    k.in(-0.07, h, -0.14, () => {
      k.block(0.34, 0.3, 0.34, yel, -0.11, 0.03, 0, TRIM, '#d8cdb2').block(0.24, 0.2, 0.3, TRIM, 0.17, 0.03, 0.0, grey, '#b9bcb8');
      for (const y of [0.2]) for (const x of [-0.205, -0.11, -0.015]) k.w(x, y, 0.17, 0.06, 0.07, LIT, TRIM); k.shop(-0.16, 0.055, 0.17, 0.17, 0.11, 2, LIT, TRIM).door(0.0, 0.03, 0.17, 0.09, 0.135, grey, LIT).shop(0.17, 0.055, 0.15, 0.17, 0.11, 2, LIT, grey);
      // the thing on the roof: a bulb that never goes out
      k.in(-0.11, 0.335, -0.02, () => { k.l([[0.055, 0], [0.055, 0.02], [0.062, 0.02], [0.062, 0.04], [0.054, 0.045], [0.062, 0.05], [0.062, 0.07], [0.056, 0.075]], [grey, IRON, '#c9d0d4', IRON, IRON, '#c9d0d4', IRON], 0, 0, 0, 12).l([[0.056, 0.075], [0.075, 0.115], [0.118, 0.17], [0.13, 0.225], [0.112, 0.285], [0.065, 0.325], [0, 0.337]], LIT, 0, 0, 0, 14, true); for (let i = 0; i < 7; i++) { const a = -0.3 + (i * (PI + 0.6)) / 6; k.bar(Math.cos(a) * 0.165, 0.225 + Math.sin(a) * 0.165, Math.cos(a) * 0.205, 0.225 + Math.sin(a) * 0.205, 0, 0.014, yel); } });
      for (const z of [-0.075, 0.045]) k.in(0.17, 0.26, z, () => { k.r(0.19, 0.01, 0.11, '#27457e', 0, 0, 0, 0.003); for (const x of [-0.032, 0.032]) k.b(0.004, 0.0115, 0.11, '#a9c3e6', x, 0, 0); k.b(0.19, 0.0115, 0.004, '#a9c3e6'); }, { rx: 0.42 });
      k.sign(S.yasno, 0.34, 0.105, -0.11, 0.335, 0.185, { lean: 0.5 });
    });
    // a charging point
    k.in(0.31, 0.03, 0.06, () => k.r(0.06, 0.16, 0.05, TRIM, 0, 0, 0, 0.01).q(0.04, 0.035, '#8ff0b0', 0, 0.105, 0.026).e([[0.004, 0.045], [-0.014, 0.018], [-0.002, 0.018], [-0.006, -0.006], [0.014, 0.024], [0.002, 0.024]].map(([x, y]) => [x * 1.2, y * 1.2]), 0.006, yel, 0, 0.045, 0.026)); k.bar(0.24, 0.075, 0.29, 0.11, 0.1, 0.008, INK);
    k.car(0.22, 0.19, '#69b7a8', PI).q(0.24, 0.12, '#bfe3c9', 0.22, 0.0312, 0.19, true).man(-0.06, 0.14, grey).man(-0.15, 0.23, yel).tree(-0.375, 0.16, 0.95).bush(-0.28, 0.24).bush(-0.02, 0.3, 0.8, '#8cc267').tree(0.37, -0.22, 1).bush(0.38, 0.28, 0.9);
  },
  nova: (k, o = {}) => {
    const [red] = C.nova; k.plate();
    const h = floors(k, o, -0.12, -0.13, 0.56, 0.38, red);
    k.in(0, h, 0, () => {
      k.block(0.56, 0.3, 0.38, red, -0.12, 0.03, -0.13, TRIM, '#b9b2a6').r(0.17, 0.44, 0.2, TRIM, 0.09, 0.03, -0.2, 0.012).r(0.19, 0.03, 0.22, red, 0.09, 0.47, -0.2);
      k.shop(-0.25, 0.06, 0.06, 0.24, 0.15, 3).door(-0.04, 0.03, 0.06, 0.1, 0.17, TRIM);
      k.r(0.54, 0.02, 0.08, TRIM, -0.12, 0.24, 0.095, 0.006);
      k.sign(S.nova, 0.54, 0.115, -0.12, 0.352, 0.07, { lean: 0.5 });
      // the thing on the roof: a parcel as big as a room
      k.in(-0.24, 0.335, -0.2, () => k.r(0.2, 0.14, 0.17, KRAFT, 0, 0, 0, 0.008).b(0.045, 0.143, 0.174, red).b(0.204, 0.143, 0.04, red), { ry: 0.25 }).ac(-0.04, 0.334, -0.2, 0.8);
      k.w(0.09, 0.36, -0.1, 0.1, 0.07, LIT, red);
    });
    // parcel locker
    k.r(0.21, 0.19, 0.075, red, 0.3, 0.03, -0.03, 0.008).r(0.23, 0.016, 0.12, TRIM, 0.3, 0.225, -0.015, 0.005); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i === 1 && j > 1) j === 2 && k.q(0.036, 0.06, GLASS, 0.224 + i * 0.05, 0.13, 0.009); else k.q(0.042, 0.036, (i + j) % 3 ? '#fff' : '#ffd9d2', 0.224 + i * 0.05, 0.042 + j * 0.044, 0.009);
    k.van(0.17, 0.235, TRIM, red, 0.12, 0.03).box(-0.22, 0.03, 0.17, 0.07, 0.055, 0.06, red, KRAFT, 0.3).box(-0.23, 0.085, 0.172, 0.05, 0.04, 0.045, red, '#e6bd88', -0.2).man(-0.1, 0.2, red).tree(-0.36, 0.2, 0.95).bush(-0.29, 0.29).bush(0.37, 0.14, 0.8).tree(0.35, -0.25, 1.1);
  },
  atb: (k, o = {}) => {
    const [red] = C.atb; k.plate(ROAD); k.ao = false; k.r(0.86, 0.012, 0.42, PAVE, 0, 0.028, -0.15, 0.004); k.ao = true;
    const h = floors(k, o, 0, -0.17, 0.8, 0.36, red);
    k.in(0, h, 0, () => {
      k.block(0.8, 0.21, 0.36, WALL, 0, 0.03, -0.17, red, '#c9c4b8').b(0.804, 0.05, 0.364, red, 0, 0.165, -0.17);
      k.shop(0.2, 0.055, 0.01, 0.34, 0.095, 5).shop(-0.33, 0.055, 0.01, 0.1, 0.095, 2);
      // the entrance is a red portal that breaks the long roof line
      k.r(0.24, 0.3, 0.1, red, -0.13, 0.03, 0.03, 0.012).door(-0.13, 0.03, 0.08, 0.13, 0.14, TRIM, LIT).r(0.2, 0.014, 0.06, TRIM, -0.13, 0.19, 0.1, 0.004);
      k.sign(S.atb, 0.32, 0.14, -0.13, 0.325, 0.075, { lean: 0.5, d: 0.035 });
      k.ac(-0.31, 0.244, -0.25, 1.1);
      // the thing on the roof: a trolley full of food
      k.in(0.19, 0.245, -0.19, () => { for (const x of [-0.09, 0.09]) for (const z of [-0.06, 0.06]) k.s(0.02, INK, x, 0.02, z, 1, 6, 4); k.b(0.22, 0.014, 0.15, IRON, 0, 0.035, 0).fr(0.2, 0.13, 0.12, 0.29, 0.2, '#e9eef0', 0, 0.06, 0).fr(0.27, 0.18, 0.004, 0.27, 0.18, '#8d979e', 0, 0.178, 0).b(0.3, 0.016, 0.014, red, 0, 0.175, 0.1).b(0.3, 0.016, 0.014, red, 0, 0.175, -0.1).b(0.014, 0.016, 0.2, red, 0.146, 0.175, 0); for (const z of [-0.08, 0.08]) k.in(-0.14, 0.17, z, () => k.b(0.012, 0.09, 0.012, IRON), { rz: 0.5 }); k.in(-0.185, 0.25, -0.1, () => k.c(0.014, 0.2, red, 0, 0, 0, 1, 7), { rx: PI / 2 });
        k.s(0.062, '#5fae4b', 0.075, 0.2, 0.03, 0.9, 8, 4).s(0.045, '#ef6a3a', -0.02, 0.2, 0.05, 1, 7, 4).l([[0.032, 0], [0.032, 0.11], [0.014, 0.14], [0.014, 0.165], [0, 0.165]], ['#fff', '#fff', '#4f9fd6', '#4f9fd6'], -0.07, 0.15, -0.035, 8).in(0.035, 0.17, -0.04, () => k.l([[0.022, 0], [0.026, 0.12], [0, 0.15]], '#e2a65a', 0, 0, 0, 7), { rz: -0.5, rx: -0.2 }); }, { ry: 0.3 });
    });
    // trolleys under their own shelter and the car park
    k.in(0.31, 0.03, 0.105, () => { for (let i = 0; i < 3; i++) k.in(-0.05 + i * 0.045, 0, 0, () => k.fr(0.03, 0.038, 0.035, 0.042, 0.05, '#cfd8dc', 0, 0.025, 0).b(0.01, 0.012, 0.052, red, -0.022, 0.062, 0).b(0.03, 0.006, 0.04, INK, 0, 0.006, 0)); k.b(0.2, 0.012, 0.1, red, 0, 0.115, 0); for (const x of [-0.09, 0.09]) k.b(0.008, 0.115, 0.008, IRON, x, 0, -0.04); });
    for (let i = 0; i < 5; i++) k.q(0.008, 0.17, '#f4efe2', -0.36 + i * 0.145, 0.0315, 0.265, true);
    k.car(-0.288, 0.265, '#3f7fb8', PI / 2).car(0.147, 0.27, '#f2c14b', -PI / 2);
    k.in(-0.145, 0.03, 0.21, () => k.fr(0.03, 0.045, 0.04, 0.045, 0.06, '#dfe6e8', 0, 0.022, 0).b(0.03, 0.006, 0.045, INK).b(0.024, 0.02, 0.04, LEAF, 0, 0.052, 0), { ry: 0.5 }).man(-0.2, 0.185, '#4f8f5b').tree(-0.385, 0.12, 0.8).tree(0.39, 0.3, 0.75);
  },
  rozetka: (k, o = {}) => {
    const [grn, yel] = C.rozetka, deep = '#05713c'; k.plate();
    const h = floors(k, o, -0.03, -0.11, 0.56, 0.42, grn);
    // the shop is a parcel: the walls are its sides, the flaps are open and the goods look out
    k.in(-0.03, h, -0.11, () => {
      k.r(0.56, 0.3, 0.42, grn, 0, 0.03, 0, 0.012).q(0.5, 0.36, '#c08f57', 0, 0.332, 0, true).b(0.57, 0.02, 0.43, yel, 0, 0.245, 0);
      const flap = (w, l, ry, x, z, a) => k.in(x, 0.325, z, () => k.in(0, 0, 0, () => k.b(w, 0.012, l, grn, 0, 0, l / 2).b(w - 0.02, 0.004, l - 0.02, '#e9bd87', 0, 0.012, l / 2), { rx: a }), { ry });
      flap(0.54, 0.16, PI, 0, -0.2, -0.85); flap(0.4, 0.13, PI / 2, 0.27, 0, -0.25); flap(0.4, 0.13, -PI / 2, -0.27, 0, -0.25);
      // the front flap carries the name
      k.sign(S.rozetka, 0.54, 0.12, 0, 0.3, 0.262, { lean: 0.75, d: 0.014 });
      k.in(-0.12, 0.33, -0.07, () => k.r(0.29, 0.2, 0.03, INK, 0, 0.03, 0, 0.008).q(0.262, 0.17, '#8fdcf8', 0, 0.045, 0.0155).e([[-0.13, 0.045], [0.03, 0.045], [-0.05, 0.14]], 0.004, '#2f9a5c', 0, 0, 0.017).e([[-0.02, 0.045], [0.13, 0.045], [0.06, 0.11]], 0.004, '#55b877', 0, 0, 0.018), { ry: 0.25, rx: -0.12 });
      k.in(0.15, 0.32, 0.03, () => k.r(0.15, 0.13, 0.15, RED, 0, 0, 0, 0.01).b(0.034, 0.133, 0.154, TRIM).b(0.154, 0.133, 0.034, TRIM).s(0.03, TRIM, -0.028, 0.145, 0, 0.7, 6, 4).s(0.03, TRIM, 0.028, 0.145, 0, 0.7, 6, 4), { ry: -0.35 });
      k.s(0.05, '#ffb02e', 0.02, 0.365, 0.1, 1, 10, 6).c(0.018, 0.2, '#5b48b0', 0.19, 0.33, -0.13, 0.9, 8).l([[0.065, 0], [0.028, 0.085], [0, 0.085]], LIT, 0.19, 0.5, -0.13, 9);
      k.shop(-0.13, 0.055, 0.21, 0.22, 0.15, 3).door(0.13, 0.03, 0.21, 0.14, 0.165, TRIM, LIT);
    });
    // pick-up lane: lockers, a scooter with a box, a person who has got it
    k.r(0.12, 0.2, 0.07, deep, 0.345, 0.03, -0.07, 0.008); for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) k.q(0.044, 0.036, (i + j) % 2 ? '#8be0b0' : '#fff', 0.32 + i * 0.05, 0.04 + j * 0.045, -0.034);
    k.in(0.26, 0.03, 0.24, () => { for (const x of [-0.055, 0.06]) k.in(x, 0.022, 0, () => k.c(0.022, 0.014, INK, 0, -0.007, 0, 1, 8), { rx: PI / 2 }); k.r(0.11, 0.02, 0.035, yel, 0, 0.025, 0, 0.005).b(0.012, 0.09, 0.016, yel, 0.05, 0.03, 0).b(0.01, 0.008, 0.06, INK, 0.05, 0.12, 0).r(0.07, 0.065, 0.07, grn, -0.045, 0.055, 0, 0.008); }, { ry: -0.35 });
    k.man(0.03, 0.2, '#f0a63c').box(0.03, 0.075, 0.232, 0.05, 0.036, 0.036, grn).tree(-0.375, 0.17, 0.95).bush(-0.29, 0.21).bush(-0.37, 0.29, 0.9, '#8cc267').box(-0.18, 0.03, 0.17, 0.075, 0.055, 0.06, grn, KRAFT, -0.3);
  },
  smartass: (k, o = {}) => {
    const [blk, coral] = C.smartass, wall = '#2b2b30', steel = '#c3c9cf', SHOW = '#4a3aa8'; k.plate('#cfc9c2'); const h = floors(k, o, 0, -0.16, 0.74, 0.34, coral);
    // a neon tube along the edges of a rectangle, on the front plane z
    const tube = (x, y, w, H, z, c, t = 0.012) => { for (const s of [-1, 1]) k.b(t, H, t, c, x + (s * w) / 2, y, z); k.b(w + t, t, t, c, x, y + H, z); };
    // somebody on an exercise bike, looks along x
    const rider = (x, y, z, c, s = 1) => k.in(x, y, z, () => { k.b(0.1, 0.008, 0.03, blk, 0, 0, 0).bar(-0.025, 0.008, -0.015, 0.05, 0, 0.009, steel).bar(0.03, 0.008, 0.045, 0.07, 0, 0.009, steel).b(0.03, 0.008, 0.02, blk, -0.018, 0.05, 0).b(0.008, 0.008, 0.035, blk, 0.046, 0.07, 0).in(0.03, 0.028, 0, () => k.c(0.024, 0.01, coral, 0, -0.005, 0, 1, 10), { rx: PI / 2 }); k.in(-0.015, 0.056, 0, () => k.l([[0.018, 0], [0.022, 0.035], [0.011, 0.062]], c, 0, 0, 0, 6).s(0.017, SKIN, 0, 0.077, 0, 1, 6, 4), { rz: -0.4 }).bar(-0.012, 0.062, 0.016, 0.02, 0.014, 0.012, INK).bar(0.006, 0.098, 0.044, 0.078, 0.014, 0.009, SKIN); }, { s });
    k.in(0, h, 0, () => {
      k.block(0.74, 0.36, 0.34, wall, 0, 0.03, -0.16, steel, '#46464e').b(0.75, 0.03, 0.35, blk, 0, 0.03, -0.16);
      // the cycle studio behind a window as wide as half the house: blue light, a coral sun, three on the bikes
      k.w(0.14, 0.075, 0.01, 0.4, 0.2, SHOW, steel, 0.014, 0.075).q(0.4, 0.06, NEON_B, 0.14, 0.076, 0.013).in(0.14, 0.2, 0.014, () => k.c(0.055, 0.003, NEON, 0, 0, 0, 1, 16), { rx: PI / 2 }); for (const s of [-1, 1]) k.q(0.012, 0.13, NEON_B, 0.14 + s * 0.17, 0.14, 0.014);
      k.b(0.4, 0.012, 0.075, blk, 0.14, 0.064, 0.047); [['#fff6ea', 0.02], [coral, 0.14], ['#7fd0ff', 0.26]].forEach(([c, x]) => rider(x, 0.076, 0.05, c, 1.05));
      // glossy mosaic beside the portal
      for (let i = 0; i < 2; i++) for (let j = 0; j < 7; j++) k.q(0.02, 0.03, [coral, '#5b6cc9', '#f3e9df', '#54545e'][(i * 3 + j * 2 + (j > 3)) % 4], -0.345 + i * 0.024, 0.07 + j * 0.036, 0.0115);
      // the sign is a light box, a coral and a blue line run along the roof
      k.b(0.75, 0.012, 0.012, NEON, 0, 0.34, 0.018).b(0.75, 0.01, 0.012, NEON_B, 0, 0.318, 0.018); k.sign(S.smartass, 0.6, 0.115, 0, 0.405, 0.03, { lean: 0.42, glow: 1.9 });
      // the thing on the roof: a dumbbell as long as the house
      k.in(0, 0.63, -0.19, () => { k.in(0, 0, 0, () => { k.c(0.026, 0.62, steel, 0, -0.31, 0, 1, 10); for (const s of [-1, 1]) for (const [y, r, d, c] of [[0.135, 0.125, 0.06, coral], [0.2, 0.105, 0.05, blk], [0.255, 0.075, 0.035, coral]]) k.l([[r * 0.86, 0], [r, d * 0.25], [r, d * 0.75], [r * 0.86, d], [0, d]], c, 0, s > 0 ? y : -y - d, 0, 14).l([[0, 0], [r * 0.86, 0]], c, 0, s > 0 ? y : -y - d, 0, 14); }, { rz: PI / 2 }); for (const s of [-1, 1]) k.fr(0.05, 0.12, 0.09, 0.03, 0.06, steel, s * 0.165, -0.236, 0).b(0.05, 0.03, 0.12, steel, s * 0.165, -0.236, 0); }, { ry: 0.12 });
      k.ac(0.3, 0.394, -0.27, 0.8);
    });
    // the black portal in a metal frame, lit from inside
    k.b(0.2, 0.25, 0.09, blk, -0.2, 0.03, 0.05).b(0.22, 0.016, 0.1, steel, -0.2, 0.28, 0.05); for (const s of [-1, 1]) k.b(0.014, 0.25, 0.1, steel, -0.2 + s * 0.103, 0.03, 0.05);
    k.door(-0.2, 0.03, 0.095, 0.1, 0.165, steel, LIT); tube(-0.2, 0.034, 0.15, 0.2, 0.1, NEON); tube(-0.2, 0.034, 0.175, 0.222, 0.099, NEON_B, 0.008); k.q(0.17, 0.12, '#8d6a63', -0.2, 0.0312, 0.17, true).q(0.11, 0.15, blk, -0.2, 0.0318, 0.18, true);
    // training outside: one lifts, one is on a mat, one on a bike
    k.q(0.19, 0.12, '#3c4a63', 0.03, 0.0315, 0.24, true).man(0.03, 0.235, coral, 0.032, 1.15).bar(-0.055, 0.17, 0.115, 0.17, 0.24, 0.008, steel); for (const s of [-1, 1]) { k.bar(0.03 + s * 0.018, 0.105, 0.03 + s * 0.045, 0.168, 0.24, 0.011, SKIN).in(0.03 + s * 0.085, 0.17, 0.24, () => k.c(0.034, 0.014, blk, 0, -0.007, 0, 1, 10), { rz: PI / 2 }); }
    k.b(0.17, 0.006, 0.07, NEON_B, 0.255, 0.03, 0.28).in(0.24, 0.056, 0.28, () => k.in(0, 0, 0, () => k.l([[0.016, -0.04], [0.02, 0], [0.012, 0.03]], '#fff6ea', 0, 0, 0, 6).s(0.018, SKIN, 0, 0.048, 0, 1, 6, 4), { rz: 1.05 }).bar(0.03, -0.012, 0.055, 0.02, 0, 0.013, INK).bar(0.055, 0.02, 0.085, -0.016, 0, 0.012, INK)); rider(0.36, 0.03, 0.13, '#5b6cc9', 1.15);
    for (const [x, z, c] of [[-0.05, 0.14, coral], [-0.005, 0.13, blk]]) k.s(0.02, c, x, 0.05, z, 1, 8, 5).arc(0.013, 0.004, steel, x, 0.07, z, 0, PI, 6, 4);
    k.tree(-0.37, 0.12, 0.85).bush(-0.36, 0.26, 1, PINE).bush(0.4, 0.3, 0.7).lamp(-0.09, 0.31, 0.16).lamp(-0.31, 0.31, 0.16);
  },
  // ---- the spaces that are not businesses, calmer than the shops
  start: (k) => {
    const hide = '#a8683c', hide2 = '#8a5230'; k.ao = false; k.r(0.96, 0.03, 0.8, PAVE, 0, 0, 0, 0.012); k.ao = true;
    // the first metres of the way: a road and a chequered line
    k.q(0.955, 0.25, ROAD, 0, 0.0312, 0.21, true); for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) k.q(0.04, 0.0417, (i + j) % 2 ? INK : '#fffdf6', -0.43 + i * 0.04, 0.0325, 0.106 + j * 0.0417, true);
    // the salary: a wallet as big as a house, full of notes
    k.in(0.02, 0.03, -0.2, () => {
      k.r(0.6, 0.36, 0.05, hide2, 0, 0, -0.055, 0.016); [['#8fbf7a', -0.17, 0.2, 0.12], ['#b49bd3', -0.05, 0.255, 0.03], ['#e9a66b', 0.08, 0.225, -0.08], ['#86b9dc', 0.19, 0.18, -0.17]].forEach(([c, x, y, a], i) => k.in(x, y, -0.02 + (i % 2) * 0.014, () => { k.b(0.2, 0.25, 0.008, c).b(0.17, 0.22, 0.01, '#fff6e2', 0, 0.015).b(0.15, 0.2, 0.012, c, 0, 0.025); k.in(0, 0.15, 0.007, () => k.c(0.042, 0.003, '#fff6e2', 0, 0, 0, 1, 12), { rx: PI / 2 }); }, { rz: a }));
      k.r(0.62, 0.3, 0.075, hide, 0, 0, 0.04, 0.02); for (let i = 0; i < 11; i++) k.b(0.03, 0.007, 0.004, '#f0c896', -0.26 + i * 0.052, 0.262, 0.078); k.r(0.15, 0.11, 0.03, hide2, 0.235, 0.12, 0.08, 0.01).in(0.2, 0.175, 0.095, () => k.c(0.028, 0.012, GOLD, 0, 0, 0, 0.8, 12), { rx: PI / 2 });
    });
    // the arrow shows where the road goes
    k.in(0.05, 0.075, 0.17, () => { k.e([[-0.37, 0.045], [0.13, 0.045], [0.13, -0.035], [0.39, 0.13], [0.13, 0.295], [0.13, 0.215], [-0.37, 0.215]], 0.08, RED).e([[0.155, 0.035], [0.31, 0.13], [0.155, 0.225]], 0.006, '#ff8a78', 0, 0, 0.041).sign(S.start, 0.44, 0.13, -0.115, 0.064, 0.044, { lean: 0, d: 0.01 }); }, { rx: -0.5 }); for (const x of [-0.22, 0.12]) k.r(0.04, 0.09, 0.04, INK, x, 0.03, 0.14, 0.006);
    pile(k, 7, 0.41, -0.17, 0.045); pile(k, 4, 0.42, -0.06); pile(k, 3, -0.4, -0.07, 0.045); k.man(-0.4, 0.02, '#3f7fb8').man(-0.3, 0.05, '#e0b13f').tree(-0.41, -0.29, 1.05).tree(0.4, -0.32, 0.8).bush(-0.4, 0.37, 0.7).bush(0.42, 0.37, 0.8, '#8cc267').bush(0.36, 0.365, 0.6);
  },
  cashback: (k) => {
    const sea = '#35aaa3', deep = '#237f7c', back = '#ef5d7c'; k.plate();
    // an open gift, and the money that comes back out of it
    k.in(-0.06, 0.03, -0.12, () => {
      k.r(0.44, 0.23, 0.34, sea, 0, 0, 0, 0.012).b(0.4, 0.004, 0.3, deep, 0, 0.231, 0).b(0.07, 0.232, 0.346, TRIM).b(0.446, 0.07, 0.346, TRIM, 0, 0.075, 0); for (const z of [-1, 1]) k.b(0.46, 0.03, 0.022, '#4cc4bc', 0, 0.21, z * 0.165).b(0.022, 0.03, 0.31, '#4cc4bc', z * 0.219, 0.21, 0);
      coin(k, 0.165, 0, 0.46, 0, { rx: -0.2 }); for (const [x, z, a] of [[-0.14, 0.09, 0.5], [0.13, 0.1, -0.6], [0.12, -0.08, 0.3], [-0.13, -0.08, -0.4]]) k.in(x, 0.235, z, () => k.c(0.045, 0.014, GOLD, 0, 0, 0, 1, 10), { rz: a });
      k.in(0, 0.46, 0, () => k.arc(0.225, 0.02, back, 0, 0, 0, -PI * 0.16, PI * 1.06, 16, 5).in(-0.225 * Math.cos(PI * 0.06), -0.225 * Math.sin(PI * 0.06), 0, () => k.e([[-0.07, 0], [0.07, 0], [0, -0.11]], 0.05, back), { rz: PI * 0.06 }), { rx: -0.2 });
    });
    // the lid leans on the box, the bow is still on it
    k.in(0.275, 0.045, -0.1, () => k.r(0.36, 0.05, 0.36, '#4cc4bc', 0.18, 0, 0, 0.01).b(0.364, 0.053, 0.07, TRIM, 0.18).b(0.07, 0.053, 0.364, TRIM, 0.18).in(0.18, 0.055, 0, () => { for (const s of [-1, 1]) k.in(0, 0.03, s * 0.055, () => k.s(0.05, back, 0, 0, 0, 0.6, 8, 5), { rx: s * -0.5 }); k.s(0.026, '#d0405f', 0, 0.03, 0, 1, 7, 4); }), { rz: 1.32 });
    pile(k, 4, 0.17, 0.16); pile(k, 2, 0.26, 0.2); k.man(-0.06, 0.15, back).man(0.05, 0.25, '#3f7fb8').box(-0.1, 0.03, 0.17, 0.035, 0.045, 0.025, TRIM, sea).tree(-0.37, 0.14, 0.95).bush(-0.35, 0.28).bush(-0.26, 0.3, 0.8, '#8cc267').bush(0.38, 0.29, 0.9);
  },
  komunalka: (k) => {
    const plaster = '#ecd2ab', brick = '#cf8a66', blue = '#4a9fd8'; k.plate();
    // a piece of a house wall with all that comes to a flat
    k.r(0.8, 0.44, 0.07, plaster, 0, 0.03, -0.27, 0.008).r(0.84, 0.03, 0.11, '#b9553d', 0, 0.47, -0.27, 0.008).b(0.81, 0.06, 0.08, STONE, 0, 0.03, -0.27); for (const [x, y] of [[-0.35, 0.4], [-0.29, 0.37], [-0.35, 0.34], [0.35, 0.13], [0.3, 0.16], [0.36, 0.19], [0.35, 0.41]]) k.b(0.055, 0.024, 0.01, brick, x, y, -0.235);
    // the meter
    k.in(-0.13, 0.12, -0.17, () => {
      k.r(0.32, 0.45, 0.13, '#e9eeec', 0, 0, 0, 0.022).r(0.34, 0.03, 0.15, SLATE, 0, 0.44, 0, 0.008); k.in(0, 0.285, 0.065, () => k.l([[0.128, 0], [0.128, 0.02], [0.108, 0.024], [0.105, 0.01], [0, 0.01]], [SLATE, INK, SLATE, '#fffdf5'], 0, 0, 0, 18), { rx: PI / 2 });
      for (let i = 0; i < 7; i++) { const a = PI * 1.1 - (i * PI * 1.2) / 6; k.in(0, 0.285, 0.077, () => k.b(0.022, 0.009, 0.003, i > 4 ? RED : i > 2 ? '#ffb02e' : '#5fae4b', 0.085, -0.0045), { rz: a }); } k.in(0, 0.285, 0.082, () => k.e([[0, 0.012], [0, -0.012], [0.082, 0]], 0.006, RED), { rz: 0.12 }).s(0.018, INK, 0, 0.285, 0.082, 1, 8, 4);
      k.b(0.23, 0.07, 0.012, INK, 0, 0.065, 0.066); for (let i = 0; i < 5; i++) k.b(0.034, 0.05, 0.006, i === 4 ? RED : '#fffdf5', -0.086 + i * 0.043, 0.075, 0.072).b(0.008, 0.028, 0.008, i === 4 ? '#fff' : INK, -0.086 + i * 0.043, 0.086, 0.072);
    });
    for (const x of [-0.21, -0.05]) k.c(0.014, 0.1, IRON, x, 0.03, -0.17, 1, 7);
    // the bill comes out of the wall and does not end
    k.r(0.27, 0.08, 0.1, SLATE, 0.21, 0.36, -0.2, 0.01).b(0.24, 0.012, 0.012, INK, 0.21, 0.378, -0.148);
    paper(k, [[0.385, -0.145], [0.375, -0.115], [0.33, -0.095], [0.28, -0.088], [0.23, -0.082], [0.18, -0.074], [0.13, -0.058], [0.085, -0.03], [0.055, 0.01], [0.045, 0.055], [0.055, 0.1], [0.065, 0.14], [0.055, 0.18], [0.042, 0.22], [0.04, 0.265], [0.055, 0.305], [0.085, 0.325], [0.115, 0.315], [0.125, 0.285], [0.105, 0.262], [0.085, 0.27]], 0.22, 0.21, (i) => (i < 1 || i > 14 ? null : i === 13 || i === 12 ? RED : i === 1 ? INK : IRON));
    // a tap with one big drop
    k.in(-0.36, 0.25, -0.22, () => k.in(0, 0, 0, () => k.c(0.016, 0.09, GOLD, 0, 0, 0, 1, 8), { rx: PI / 2 }).c(0.02, 0.05, GOLD, 0, -0.025, 0.09, 1, 8).c(0.012, 0.03, GOLD, 0, 0.02, 0.06, 1, 6).b(0.07, 0.012, 0.018, RED, 0, 0.05, 0.06)).l([[0, 0], [0.026, 0.012], [0.032, 0.034], [0.018, 0.064], [0, 0.092]], blue, -0.36, 0.095, -0.13, 9, true).l([[0.075, 0], [0.07, 0.008], [0, 0.008]], '#8cc8ea', -0.35, 0.03, -0.11, 12);
    k.man(0, 0.1, '#4f8f5b').man(-0.1, 0.2, '#c4503c').tree(-0.37, 0.12, 0.9).bush(-0.35, 0.27).bush(-0.25, 0.29, 0.8, '#8cc267').bush(0.38, 0.02, 0.9).bush(0.37, 0.3, 0.8); pile(k, 3, -0.05, 0.29, 0.032);
  },
  notice: (k) => {
    const blue = '#4f8fe6', bell = '#ffc531'; k.plate();
    // a phone as tall as a house
    k.r(0.5, 0.035, 0.22, SLATE, -0.07, 0.03, -0.17, 0.01);
    k.in(-0.07, 0.055, -0.15, () => {
      k.r(0.4, 0.62, 0.045, INK, 0, 0, 0, 0.022).q(0.355, 0.56, blue, 0, 0.03, 0.0232).q(0.355, 0.2, '#7fb2f4', 0, 0.39, 0.0236).b(0.09, 0.014, 0.004, INK, 0, 0.565, 0.0235); for (const y of [0.4, 0.46]) k.b(0.006, 0.045, 0.02, SLATE, 0.201, y, 0);
      // the messages push each other out of the screen
      [[0.055, 0.035, 0.33, '#5fbf72'], [0.185, 0.045, 0.35, '#b07fe0'], [0.315, 0.065, 0.39, '#ff8a3c']].forEach(([y, z, w, c], i) => { k.r(w, 0.108, 0.022, '#fffdf6', 0, y, z, 0.012).r(0.066, 0.066, 0.01, c, -w / 2 + 0.055, y + 0.02, z + 0.012, 0.005).b(w * 0.46, 0.017, 0.004, INK, 0.035, y + 0.064, z + 0.011).b(w * (0.5 - i * 0.06), 0.013, 0.004, '#aab3ba', 0.035 + w * (i * -0.03 + 0.02), y + 0.03, z + 0.011); });
    }, { rx: -0.24 });
    // the bell and the red badge
    k.in(0.15, 0.42, -0.09, () => {
      k.l([[0.15, 0], [0.155, 0.018], [0.125, 0.05], [0.108, 0.1], [0.1, 0.16], [0.07, 0.215], [0, 0.235]], [GOLD, bell, bell, bell, bell, '#ffd766'], 0, 0, 0, 14, true).c(0.148, 0.004, '#b97e14', 0, 0.002, 0, 1, 14).s(0.042, '#c98a1d', 0.012, -0.012, 0, 1, 8, 5).arc(0.026, 0.011, GOLD, 0, 0.25, 0, 0, 2 * PI, 9, 5);
    }, { rz: -0.32, rx: -0.12 });
    for (const [R, a, b] of [[0.2, -0.75, 0.05], [0.245, -0.65, -0.05]]) k.in(0.17, 0.5, -0.09, () => k.arc(R * 0.93, 0.009, '#f0a020', 0, 0, 0, a, b, 6, 4)); 
    k.in(0.27, 0.655, -0.03, () => k.in(0, 0, 0, () => k.c(0.066, 0.026, RED, 0, 0, 0, 0.92, 16), { rx: PI / 2 }).b(0.018, 0.07, 0.006, '#fff', 0.004, -0.035, 0.029).in(0.004, 0.035, 0.029, () => k.b(0.032, 0.014, 0.006, '#fff', -0.014, -0.012), { rz: 0.6 }), { rx: -0.35 });
    k.in(0.22, 0.03, 0.17, () => k.e([[-0.08, 0.05], [-0.03, 0.05], [-0.05, 0], [0.01, 0.05], [0.08, 0.05], [0.08, 0.15], [-0.08, 0.15]], 0.03, '#fffdf6').s(0.012, INK, -0.04, 0.1, 0.017, 1, 6, 4).s(0.012, INK, 0, 0.1, 0.017, 1, 6, 4).s(0.012, INK, 0.04, 0.1, 0.017, 1, 6, 4), { ry: -0.25, rx: -0.15 });
    k.man(-0.08, 0.13, '#ff8a3c').man(0.04, 0.2, '#4f8f5b').man(-0.17, 0.21, '#6b4bb8').tree(-0.37, 0.08, 0.95).bush(-0.35, 0.25).bush(-0.27, 0.3, 0.8, '#8cc267').bush(0.38, 0.28, 0.9).lamp(0.37, 0.12, 0.15);
  },
  pound: (k) => {
    const NET = '#aeb8bf'; k.ao = false; k.r(0.96, 0.03, 0.8, ROAD, 0, 0, 0, 0.012); k.ao = true;
    // a fence on three sides
    const run = (n, l) => { for (let i = 0; i <= n; i++) k.b(0.014, 0.23, 0.014, SLATE, -l / 2 + (l * i) / n, 0, 0); for (const y of [0.02, 0.215]) k.b(l, 0.01, 0.01, NET, 0, y, 0); for (let i = 0; i < n; i++) { const a = -l / 2 + (l * i) / n, b = a + l / n; k.bar(a, 0.025, b, 0.215, 0, 0.006, NET).bar(a, 0.215, b, 0.025, 0, 0.006, NET); } };
    k.in(0, 0.03, -0.37, () => run(7, 0.9)); for (const s of [-1, 1]) k.in(s * 0.45, 0.03, -0.09, () => run(4, 0.56), { ry: PI / 2 });
    k.sign(S.pound, 0.74, 0.105, 0, 0.27, -0.34, { lean: 0.4 });
    // the catch: cars nose to tail, two of them one on the other
    for (let i = 0; i < 5; i++) k.q(0.008, 0.3, '#f4efe2', -0.4 + i * 0.2, 0.0315, -0.16, true);
    const at = (x, y, z, c, ry, s = 1.3) => k.in(x, y, z, () => k.car(0, 0, c, 0, 0), { ry, s }); at(-0.3, 0.03, -0.17, '#3f7fb8', -PI / 2); at(-0.3, 0.17, -0.18, '#f2c14b', -PI / 2 + 0.14, 1.25); at(-0.1, 0.03, -0.17, '#e9ecec', -PI / 2); at(0.1, 0.03, -0.16, '#5fa36a', -PI / 2 - 0.05); at(0.3, 0.03, -0.17, '#a55bb5', -PI / 2); at(-0.2, 0.03, 0.14, RED, 0.12, 1.55);
    // a clamp on the wheel of the red one
    k.in(-0.05, 0.066, 0.212, () => k.in(0, 0, 0, () => k.c(0.052, 0.022, '#ffd23f', 0, 0, 0, 0.9, 12).c(0.02, 0.027, INK, 0, 0, 0, 1, 8), { rx: PI / 2 }).in(0, 0, 0.008, () => k.b(0.14, 0.03, 0.014, '#ffd23f', 0.05, -0.015), { rz: 0.7 }), { ry: 0.12 });
    // the box of the guard and the bar, closed of course
    k.in(0.35, 0.03, 0.2, () => k.r(0.17, 0.23, 0.16, TRIM, 0, 0, 0, 0.008).b(0.174, 0.05, 0.164, '#2f3b4a', 0, 0.03, 0).w(0, 0.11, 0.08, 0.11, 0.08, LIT, '#2f3b4a', 0.01, 0.012).r(0.21, 0.03, 0.2, RED, 0, 0.23, 0.01, 0.008).c(0.024, 0.035, '#ffb02e', 0, 0.26, 0, 0.8, 8));
    k.r(0.05, 0.15, 0.05, '#ffd23f', 0.22, 0.03, 0.335, 0.006).r(0.03, 0.12, 0.03, SLATE, -0.44, 0.03, 0.335, 0.004); for (let i = 0; i < 9; i++) k.b(0.075, 0.03, 0.022, i % 2 ? '#fffdf6' : RED, 0.215 - i * 0.075, 0.14, 0.335);
    k.man(0.12, 0.27, '#e0b13f').lamp(-0.44, 0.24, 0.24).c(0.026, 0.05, '#ff8a3c', 0.44, 0.03, 0.35, 0.2, 7);
  },
  parking: (k) => {
    k.ao = false; k.r(0.96, 0.03, 0.8, '#c9d8a0', 0, 0, 0, 0.012).r(0.62, 0.008, 0.62, ROAD, 0.15, 0.027, 0.07, 0.003); k.ao = true;
    // three places, the middle one is free
    for (let i = 0; i < 4; i++) k.q(0.012, 0.36, '#fffdf6', -0.12 + i * 0.185, 0.0362, -0.03, true); k.q(0.16, 0.34, '#7cc79a', 0.1575, 0.0358, -0.03, true); for (let i = 0; i < 3; i++) k.r(0.13, 0.022, 0.03, TRIM, -0.0275 + i * 0.185, 0.035, -0.2, 0.006);
    k.in(-0.0275, 0.035, -0.03, () => k.car(0, 0, '#ef8a3c', 0, 0), { ry: -PI / 2, s: 1.45 }).in(0.3425, 0.035, -0.03, () => k.car(0, 0, '#f3f1ea', 0, 0), { ry: -PI / 2, s: 1.45 });
    k.in(0.12, 0.035, 0.265, () => k.car(0, 0, '#4fa3c7', 0, 0), { ry: 0.06, s: 1.45 });
    // the sign
    k.in(0.36, 0.03, -0.31, () => k.c(0.016, 0.3, IRON, 0, 0, 0, 1, 8).r(0.25, 0.25, 0.03, '#fffdf6', 0, 0.27, 0.015, 0.012).sign(S.parking, 0.2, 0.2, 0, 0.295, 0.04, { lean: 0, d: 0.012 }));
    // the shade: a big old tree, a bench and a nap
    k.in(-0.305, 0.03, -0.2, () => k.c(0.045, 0.2, BARK, 0, 0, 0, 0.7, 8).s(0.17, LEAF, 0, 0.32, 0, 0.92, 10, 6).s(0.12, '#7dba62', 0.1, 0.27, 0.07, 0.95, 9, 5).s(0.115, '#5f9d4a', -0.075, 0.26, 0.07, 0.95, 9, 5).s(0.1, '#8cc267', 0.02, 0.41, 0.04, 0.9, 9, 5));
    k.in(-0.33, 0.03, 0.08, () => { for (const x of [-0.07, 0.07]) k.b(0.014, 0.045, 0.06, INK, x); for (const z of [-0.02, 0.012]) k.b(0.19, 0.01, 0.026, WOOD, 0, 0.045, z); for (const y of [0.07, 0.1]) k.b(0.19, 0.022, 0.01, WOOD, 0, y, -0.042); }, { ry: 0.15 }).man(-0.355, 0.085, '#c4503c', 0.075).man(-0.3, 0.09, '#3f7fb8', 0.075);
    k.q(0.17, 0.13, '#f3ead0', -0.32, 0.0325, 0.27, true); for (let i = 0; i < 4; i++) k.q(0.02, 0.13, RED, -0.385 + i * 0.043, 0.0332, 0.27, true); k.r(0.05, 0.035, 0.04, WOOD, -0.35, 0.034, 0.26, 0.005).arc(0.022, 0.004, BARK, -0.35, 0.068, 0.26, 0, PI, 6, 4).s(0.016, RED, -0.29, 0.046, 0.29, 1, 6, 4).s(0.016, '#7bbf4a', -0.265, 0.046, 0.265, 1, 6, 4);
    k.bush(-0.43, 0.18, 0.9, '#8cc267').bush(-0.2, 0.36, 0.7).bush(-0.43, 0.36, 0.8).bush(0.2, -0.33, 0.9).bush(0.09, -0.35, 1.05, '#8cc267').bush(-0.02, -0.34, 0.85);
  },
  tow: (k) => {
    const sun = '#ffb81f', dk = '#3a4350'; k.ao = false; k.r(0.96, 0.03, 0.8, PAVE, 0, 0, 0, 0.012); k.ao = true; k.q(0.955, 0.42, ROAD, 0, 0.0312, 0.0, true); for (let i = 0; i < 6; i++) k.q(0.09, 0.012, '#fffdf6', -0.4 + i * 0.16, 0.0322, 0.185, true);
    // the truck fills the road and looks along it
    k.in(-0.01, 0.03, -0.03, () => {
      for (const x of [-0.3, -0.17, 0.25]) for (const s of [-1, 1]) k.in(x, 0.062, s * 0.125, () => k.c(0.062, 0.05, INK, 0, -0.025, 0, 1, 11).c(0.03, 0.054, '#cfd6da', 0, -0.027, 0, 1, 6), { rx: PI / 2 });
      k.r(0.8, 0.05, 0.2, dk, 0, 0.07, 0, 0.008).r(0.24, 0.1, 0.28, sun, 0.28, 0.1, 0, 0.018).r(0.17, 0.13, 0.27, sun, 0.235, 0.19, 0, 0.02).b(0.016, 0.035, 0.24, TRIM, 0.4, 0.08, 0).fr(0.05, 0.24, 0.1, 0.012, 0.23, GLASS, 0.325, 0.2, 0, -0.016); for (const s of [-1, 1]) k.in(0.235, 0.215, s * 0.1355, () => k.b(0.11, 0.075, 0.004, GLASS, 0, 0, 0)).b(0.006, 0.03, 0.05, LIT, 0.402, 0.135, s * 0.095).b(0.02, 0.05, 0.02, INK, 0.33, 0.21, s * 0.155);
      k.r(0.05, 0.026, 0.22, INK, 0.23, 0.32, 0, 0.006); for (const s of [-1, 1]) k.r(0.045, 0.045, 0.075, '#ff8a1f', 0.23, 0.335, s * 0.065, 0.012);
      // the bed is tilted, the car is on it, the hook holds
      k.in(-0.42, 0.105, 0, () => { k.r(0.54, 0.026, 0.28, sun, 0.265, 0, 0, 0.006); for (const s of [-1, 1]) k.b(0.53, 0.035, 0.014, dk, 0.265, 0.02, s * 0.135); for (let i = 0; i < 6; i++) k.q(0.04, 0.026, i % 2 ? INK : TRIM, 0.06 + i * 0.08, 0, 0.1405); k.in(0.235, 0.027, 0, () => k.car(0, 0, '#e0483c', 0, 0), { s: 1.95 }); }, { rz: 0.17 });
      k.r(0.04, 0.32, 0.2, dk, 0.115, 0.1, 0, 0.006); k.bar(0.115, 0.4, -0.06, 0.475, 0, 0.034, sun).c(0.024, 0.05, dk, 0.115, 0.385, 0, 1, 8).b(0.006, 0.1, 0.006, INK, -0.055, 0.375, 0).arc(0.022, 0.007, IRON, -0.055, 0.355, 0, -PI, PI * 0.6, 8, 5);
    });
    // where the car stood: an empty outline, a sign, a sad owner
    k.in(-0.25, 0.032, 0.29, () => { for (const z of [-0.055, 0.055]) for (let i = 0; i < 5; i++) k.q(0.03, 0.008, RED, -0.1 + i * 0.05, 0, z, true); for (const x of [-0.12, 0.12]) for (let i = 0; i < 2; i++) k.q(0.008, 0.03, RED, x, 0, -0.027 + i * 0.054, true); }).man(-0.06, 0.29, '#3f7fb8');
    k.in(0.12, 0.03, 0.3, () => k.c(0.009, 0.17, IRON, 0, 0, 0, 1, 6).in(0, 0.215, 0.004, () => k.in(0, 0, 0, () => k.c(0.062, 0.012, RED, 0, 0, 0, 1, 16).c(0.047, 0.014, '#2f68c8', 0, 0, 0, 1, 14), { rx: PI / 2 }).in(0, 0, 0.0155, () => k.b(0.1, 0.014, 0.004, RED, 0, -0.007), { rz: -0.785 }).in(0, 0, 0.0155, () => k.b(0.1, 0.014, 0.004, RED, 0, -0.007), { rz: 0.785 })), { rx: -0.15 });
    for (const [x, z] of [[0.27, 0.27], [0.38, 0.29]]) k.b(0.05, 0.008, 0.05, '#ff7a2a', x, 0.03, z).l([[0.02, 0], [0.014, 0.025], [0.009, 0.045], [0, 0.065]], ['#ff7a2a', '#fffdf6', '#ff7a2a'], x, 0.038, z, 7);
    k.tree(-0.4, -0.31, 0.95).bush(-0.28, -0.32).bush(-0.18, -0.33, 0.8, '#8cc267').tree(0.4, -0.32, 0.85).bush(0.28, -0.33, 0.9).lamp(0.08, -0.31, 0.24).bush(-0.43, 0.34, 0.8);
  },
  subs: (k) => {
    const lilac = '#8d6fd1', pale = '#c9b6f2'; k.plate();
    // a phone lies in the grass, and all it was once signed up for stands over it like a tail of a peacock
    k.in(0, 0.05, -0.12, () => [['#e8453c', -0.92], ['#2fae6b', -0.46], ['#3d8fe0', 0], ['#ff9a2e', 0.46], ['#d9579b', 0.92]].forEach(([c, a], i) => k.in(0, 0, i * 0.013, () => {
      k.r(0.235, 0.46, 0.012, '#fffdf6', 0, 0.06, 0, 0.005).r(0.205, 0.19, 0.01, c, 0, 0.315, 0.005, 0.004).b(0.13, 0.014, 0.003, IRON, 0, 0.28, 0.0065).b(0.08, 0.017, 0.003, RED, 0, 0.245, 0.0065);
      k.in(0, 0.41, 0.0125, () => { const w = '#ffffff'; if (i === 0) k.e([[-0.03, -0.042], [0.046, 0], [-0.03, 0.042]], 0.008, w); if (i === 1) k.b(0.01, 0.08, 0.008, w, 0.025, -0.03).b(0.01, 0.07, 0.008, w, -0.025, -0.035).b(0.06, 0.018, 0.008, w, 0, 0.037).s(0.019, w, -0.034, -0.036, 0, 0.8, 8, 4).s(0.019, w, 0.016, -0.031, 0, 0.8, 8, 4);
        if (i === 2) k.b(0.09, 0.03, 0.008, w, 0, -0.03).in(0, 0, -0.004, () => { for (const [x, y, r] of [[-0.036, -0.012, 0.022], [0.0, 0.006, 0.034], [0.04, -0.01, 0.024]]) k.c(r, 0.008, w, x, 0, -y, 1, 12); }, { rx: PI / 2 }); if (i === 3) k.b(0.1, 0.014, 0.008, w, 0, -0.007).b(0.016, 0.07, 0.008, w, -0.035, -0.035).b(0.016, 0.07, 0.008, w, 0.035, -0.035).b(0.012, 0.044, 0.008, w, -0.052, -0.022).b(0.012, 0.044, 0.008, w, 0.052, -0.022);
        if (i === 4) k.e([[0, -0.045], [0.045, 0.002], [0.046, 0.024], [0.03, 0.038], [0.012, 0.034], [0, 0.018], [-0.012, 0.034], [-0.03, 0.038], [-0.046, 0.024], [-0.045, 0.002]], 0.008, w); }, { s: 1.25 });
    }, { rz: -a })), { rx: -0.16 });
    k.in(0, 0.075, 0.03, () => k.r(0.56, 0.04, 0.27, INK, 0, 0, 0, 0.014).q(0.49, 0.225, lilac, 0, 0.0405, 0, true).q(0.49, 0.05, pale, 0, 0.041, -0.087, true).b(0.012, 0.003, 0.07, INK, -0.262, 0.04, 0), { rx: 0.38 });
    // each of them still sends its small bill
    for (const [x, n] of [[-0.17, 5], [0, 7], [0.17, 6]]) paper(k, [[0.066, 0.145], [0.058, 0.158], [0.045, 0.175], [0.036, 0.205], [0.034, 0.24], [0.036, 0.275], [0.045, 0.305], [0.07, 0.32]].slice(0, n + 1), 0.11, x, (i) => (i === n - 2 ? RED : i ? IRON : null));
    // nobody has looked here for a year: a web and its owner
    const web = [[-0.37, 0.3], [-0.42, 0.03], [-0.27, 0.07]]; k.in(0, 0, -0.03, () => { const [a, b, c] = web, m = ([x, y], [u, v], t) => [x + (u - x) * t, y + (v - y) * t]; for (const e of [b, m(b, c, 0.5), c]) k.bar(...a, ...e, 0, 0.004, '#fffdf6'); for (const t of [0.35, 0.6, 0.85]) k.bar(...m(a, b, t), ...m(a, m(b, c, 0.5), t * 0.94), 0, 0.004, '#fffdf6').bar(...m(a, m(b, c, 0.5), t * 0.94), ...m(a, c, t), 0, 0.004, '#fffdf6'); k.s(0.018, INK, -0.36, 0.17, 0.006, 1, 7, 4); });
    k.man(0.31, 0.15, '#4b6ea8').tree(0.38, -0.02, 0.75).bush(-0.36, 0.14).bush(-0.37, 0.27, 0.9, '#8cc267').bush(0.36, 0.28).tree(-0.38, -0.3, 0.6).bush(0.27, 0.3, 0.7); pile(k, 3, 0.29, 0.22, 0.03);
  },
};
