// 3D table with a district per colour group. Knows nothing about rules: it is told the dice, the path and the owners, and plays them.
import {
  AmbientLight, BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide,
  ExtrudeGeometry, Float32BufferAttribute, Fog, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, MeshBasicMaterial, MeshStandardMaterial,
  PCFShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion, Raycaster, Scene, Shape, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BRANDS, PLACES, Kit as BrandKit, MODELS as BUILDINGS, brandMaterial } from '../brands/brands.js';
import { Kit } from './table-models.js';
import { addFx } from './table-fx.js';
import { createUkraine } from '../world/a-ukraine.js';
import { post } from '../world/post.js';
import { cardStage } from './table-card.js';
import { addTown } from './table-town.js';
import { addParty } from './table-finale-scene.js';
import { createTroupe, boardRoute, towRoute, paceOf } from '../pieces/pieces.js';

// the model of every space, the same names as in brands.js
const MODEL = {}, IDS = {}; for (const b of [...BRANDS, ...PLACES]) for (const i of [b.i].flat()) { MODEL[i] = BUILDINGS[b.id]; IDS[i] = b.id; }
// The card turns a building, so its side walls are seen from near. Where they were bare they get windows, a plinth, a downpipe and a vent; the shape
// and the colours stay. Middle x and z of the walls, half their width, half their depth, their height, windows: y, width, height, frame, rows.
const SIDES = {
  kulynychi: [-0.06, -0.14, 0.27, 0.15, 0.25, 0.1, 0.07, 0.1, '#f3cfc0'], avrora: [-0.04, -0.15, 0.35, 0.18, 0.25, 0.09, 0.1, 0.1, '#fffaf0'], prostor: [-0.09, -0.15, 0.29, 0.18, 0.22, 0.085, 0.1, 0.1, '#e6007e'],
  fora: [-0.12, -0.14, 0.25, 0.18, 0.22, 0.085, 0.09, 0.1, '#12994f'], budmen: [-0.13, -0.13, 0.255, 0.19, 0.25, 0.09, 0.09, 0.1, '#fffaf0'], jysk: [0, -0.15, 0.38, 0.19, 0.2, 0.08, 0.11, 0.1, '#fffaf0'],
  kyivstar: [-0.1, -0.13, 0.25, 0.18, 0.21, 0.09, 0.08, 0.1, '#1e96e8'], nova: [-0.12, -0.13, 0.28, 0.19, 0.28, 0.1, 0.09, 0.12, '#fffaf0'], atb: [0, -0.17, 0.4, 0.18, 0.12, 0.06, 0.1, 0.08, '#d8232a'],
  rozetka: [-0.03, -0.11, 0.28, 0.21, 0.23, 0.075, 0.12, 0.12, '#fffaf0'], mono: [-0.03, -0.14, 0.165, 0.14, 0.5, 0.25, 0.055, 0.065, '#4a4f5e', 3], epicentr: [-0.02, -0.16, 0.4, 0.2, 0.3], smartass: [0, -0.16, 0.37, 0.17, 0.36, 0.13, 0.09, 0.12, '#ff8142'],
};
export const dress = (k, i, level) => {
  const q = SIDES[IDS[i]]; if (!q) return; const [x, z, w, d, h, y, ww, wh, frame, rows = 1] = q, up = Math.min(4, level) * 0.085;
  for (const s of [-1, 1]) k.in(x, up, z, () => {
    if (!frame) { for (let n = -1; n < 2; n++) k.b(0.05, h - 0.03, 0.012, '#fffaf0', n * 0.115, 0.04, w); return; }
    for (let n = 0; n < rows; n++) for (const u of [-1, 1]) k.w(u * d * 0.48, y + n * (wh + 0.05), w, ww, wh, (n + u) % 3 ? '#ffe27a' : '#9cc7d3', frame, 0.012, 0.014).b(ww + 0.03, 0.01, 0.022, frame, u * d * 0.48, y + n * (wh + 0.05) - 0.022, w + 0.006);
    if (rows > 1) return; k.b(d * 1.9, 0.026, 0.008, '#8b8f8c', 0, 0.03, w).c(0.0075, h - 0.02, '#c9ccc6', -s * d * 0.9, 0.035, w + 0.01, 1, 5).r(0.05, 0.034, 0.014, '#d5d8d6', 0, y + wh * 0.55, w + 0.004, 0.004).b(0.036, 0.004, 0.016, '#7c8583', 0, y + wh * 0.55 + 0.011, w + 0.005).b(0.036, 0.004, 0.016, '#7c8583', 0, y + wh * 0.55 + 0.021, w + 0.005);
  }, { ry: (s * Math.PI) / 2 });
};

// The ring, seen from three quarters. Buildings stand upright and are the heroes, words lie on cream and are never behind them:
// near row: building inside, words at the outer edge; far row: words inside, building behind them; sides: words inside, building at
// the edge and lower, because it stands in front of the next one. Tokens walk in front of the near buildings and on the inner walk.
const CW = 1.22, CZ = 1.2, DR = 3, DS = 2.05; // width of a space in a row, on a side; depth of a row, of a side
const X = 4.5 * CW, Z = 4.5 * CZ, HX = X + DS, HZ = Z + DR, WALK_W = 0.84, TOP = 0.32, FOV = 8;
// Pieces have their own lane, clear of the words. A piece is a round stand (0.29) with a figure up to 0.8 high, and in the picture
// its head goes 0.8 up the table: that is why the lane of the far row is so far from its words.
const ZONES = [ // from the inner edge outwards; a building may stand a little over the edge of its space, words never
  { model: [-0.36, 1.2], lane: 1.08, bar: 1.42, words: [1.7, 2.94] },
  { words: [0.05, 1.29], lane: -0.53, bar: 1.36, model: [1.38, 2.7] },
  { words: [0.45, 1.44], lane: -0.54, bar: 1.5, model: [1.6, 3.1] },
];
const CORNER = [{ model: -0.38, lane: 0.48, words: 1.41 }, { model: -0.8, lane: 1.2, words: 0.36 }]; // near and far, along z from the middle
const INK = '#12323b', CREAM = '#f7f1e3', SEA = '#a5c9ce', GAP = '#cfc6b0', WALK = '#e7dfcb';
// One bar names the district. The brick one is darker than in the first proposal, away from the red owner.
export const BARS = ['#4f4238', '#5fd3ee', '#9d48d2', '#eb9c4c', '#821d04', '#fbe338', '#377c60', '#1b2a82'];
const PLACE = { start: '#8fc0cc', jail: '#8fc0cc', rest: '#d3e0b2', gojail: '#a4bcc6' };
const V3 = (x, y, z) => new Vector3(x, y, z);
const UP = V3(0, 1, 0);
const side = (i) => Math.floor(i / 10), corner = (i) => i % 10 === 0;
function tilePos(i) { const k = i % 10, n = side(i), a = k - 5; if (!k) return V3([-1, 1, 1, -1][n] * (X + DS / 2), TOP, [1, 1, -1, -1][n] * (Z + DR / 2)); return [V3(a * CW, TOP, Z + DR / 2), V3(X + DS / 2, TOP, -a * CZ), V3(-a * CW, TOP, -Z - DR / 2), V3(-X - DS / 2, TOP, a * CZ)][n]; }
const outward = (i) => [V3(0, 0, 1), V3(1, 0, 0), V3(0, 0, -1), V3(-1, 0, 0)][side(i)], along = (i) => (side(i) % 2 ? V3(0, 0, 1) : V3(1, 0, 0));
// a point of a space: `d` from the inner edge outwards, `a` along the side
// at the corners a side space is next to a building or to a price of the other row: pieces step away from it
const ENDS = { 11: -0.45, 39: -0.45, 19: 0.5, 31: 0.5 };
const place4 = (i) => CORNER[side(i) > 1 ? 1 : 0];
const spot = (i, d, a = 0) => tilePos(i).add(outward(i).multiplyScalar(d - (side(i) % 2 ? DS : DR) / 2)).add(along(i).multiplyScalar(a));
const mid = ([a, b]) => (a + b) / 2;

const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export function create(canvas, { tiles, players, colors, me = 0, phone, reduced, onTile, onView, onTown, onZoom, onDice, onStep }) {
  const zone = (i) => ZONES[side(i) % 2 ? 1 : side(i)];
  // the middle of the lower edge of the words: the amount always stands on one line, a longer name grows up from it
  const labelAt = (i) => (corner(i) ? tilePos(i).add(V3(0, 0, place4(i).words)) : side(i) % 2 ? spot(i, mid(zone(i).words)).add(V3(0, 0, CZ / 2 - 0.15)) : spot(i, zone(i).words[side(i) ? 0 : 1]));
  // A building keeps its shape and fills the place it is given: width, depth, height.
  const modelOf = (t, w, d, h = 9, { turn = 0, over = 1, level = 0 } = {}) => { const k = new BrandKit(); MODEL[t.i](k, { level }); dress(k, t.i, level); const g = k.merge().rotateY(turn); g.computeBoundingBox(); const b = g.boundingBox, f = over * Math.min(w / (b.max.x - b.min.x), d / (b.max.z - b.min.z), h / b.max.y); return g.translate(-(b.max.x + b.min.x) / 2, 0, -(b.max.z + b.min.z) / 2).scale(f, f, f); };
  const modelAt = (i) => (corner(i) ? tilePos(i).add(V3(0, 0, place4(i).model)) : spot(i, mid(zone(i).model) + (i === 1 || i === 9 ? 0.16 : 0), i === 1 ? 0.2 : i === 9 ? -0.2 : 0));
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: phone ? 'default' : 'high-performance', preserveDrawingBuffer: false });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  let ratio = Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(ratio);
  const scene = new Scene();
  scene.background = null;
  scene.fog = new Fog(SEA, 40, 90);
  const camera = new PerspectiveCamera(FOV, 1, 4, 600);

  const hemi = new HemisphereLight('#f2f8ff', '#cfc4b0', 1.3), amb = new AmbientLight('#ffffff', 0.24); scene.add(hemi, amb);
  const sun = new DirectionalLight('#fff0d8', 2.45);
  sun.position.set(-7, 12, 9.5); // from the side: long shadows show the height
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(phone ? 2048 : 4096);
  Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 21, bottom: -19, near: 1, far: 110 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  scene.add(sun); const cardSun = sun.clone(); // the pictures of the cards keep their daylight

  const mats = new Map();
  const mat = (c, o = {}) => { const k = c + JSON.stringify(o); if (!mats.has(k)) mats.set(k, new MeshLambertMaterial({ color: c, ...o })); return mats.get(k); };
  const mesh = (g, m, x = 0, y = 0, z = 0, cast = true) => { const o = new Mesh(g, typeof m === 'string' ? mat(m) : m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; return o; };
  // Bakes a group of small meshes into one mesh with vertex colours.
  const paint = new MeshLambertMaterial({ vertexColors: true });
  const signed = brandMaterial();
  const bake = (group) => { const k = new Kit(); group.updateMatrixWorld(true); group.traverse((o) => { if (o.isMesh) { k.at.copy(o.matrixWorld); k.put(o.geometry, '#' + o.material.color.getHexString(), 0, 0, 0, 1, 1, 1); o.geometry.dispose(); } }); const m = new Mesh(k.merge(), paint); m.castShadow = m.receiveShadow = true; const g = new Group(); g.add(m); return g; };

  // ---- the ring; the land around it is ../world/
  const slab = (hx, hz, r, h, c, y) => {
    const s = new Shape(); s.moveTo(-hx + r, -hz); s.lineTo(hx - r, -hz); s.quadraticCurveTo(hx, -hz, hx, -hz + r); s.lineTo(hx, hz - r);
    s.quadraticCurveTo(hx, hz, hx - r, hz); s.lineTo(-hx + r, hz); s.quadraticCurveTo(-hx, hz, -hx, hz - r); s.lineTo(-hx, -hz + r); s.quadraticCurveTo(-hx, -hz, -hx + r, -hz);
    const m = mesh(new ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 6 }), c, 0, y, 0); m.rotation.x = -Math.PI / 2; return m;
  };
  scene.add(slab(HX + 0.02, HZ + 0.02, 0.2, 0.26, GAP, 0), slab(X - 0.02, Z - 0.02, 0.1, 0.3, WALK, 0));

  // ---- spaces: one merged mesh, and an invisible box per space for the pointer
  const base = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), 40), ZERO = new Matrix4().makeScale(0, 0, 0), I4 = new Quaternion();
  const size = (i) => (corner(i) ? [DS, DR] : side(i) % 2 ? [DS, CZ] : [CW, DR]);
  tiles.forEach((t) => { const p = tilePos(t.i), [w, d] = size(t.i); base.setMatrixAt(t.i, new Matrix4().compose(V3(p.x, 0.25, p.z), I4, V3(w, 0.2, d))); });
  base.visible = false; scene.add(base);
  const plate = (w, d, h, q = 0.07) => { const s = new Shape(), x = w / 2, y = d / 2; s.moveTo(-x + q, -y); s.lineTo(x - q, -y); s.quadraticCurveTo(x, -y, x, -y + q); s.lineTo(x, y - q); s.quadraticCurveTo(x, y, x - q, y); s.lineTo(-x + q, y); s.quadraticCurveTo(-x, y, -x, y - q); s.lineTo(-x, -y + q); s.quadraticCurveTo(-x, -y, -x + q, -y); return new ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 3 }).rotateX(-Math.PI / 2); };
  const kit = new Kit();
  const patch = (i, m, h2, c, wide, y = TOP) => { const q = spot(i, m), [w, d] = side(i) % 2 ? [h2 * 2, CZ * wide] : [CW * wide, h2 * 2]; kit.put(plate(w, d, 0.02, 0.04), c, q.x, y, q.z, 1, 1, 1); };
  tiles.forEach((t) => {
    const p = tilePos(t.i), [w, d] = size(t.i), i = t.i; kit.at.identity();
    kit.put(plate(w - 0.045, d - 0.045, 0.07), CREAM, p.x, TOP - 0.07, p.z, 1, 1, 1); if (corner(i)) return;
    // the mark between the building and the words: a band for a group, a thin grey line for transport and services
    const m = zone(i).bar;
    if (t.type === 'street') { patch(i, m, 0.07, INK, 0.95); patch(i, m, 0.05, BARS[t.g], 0.92, TOP + 0.006); } else if (t.price) patch(i, m, 0.018, '#93a1a5', 0.9);
  });
  // the walk of the pieces is paved
  kit.at.identity(); for (let q = -13; q <= 13; q++) for (const s of [-1, 1]) { if (Math.abs(q * 0.4) < X) kit.b(0.012, 0.004, WALK_W - 0.06, '#d8cdb3', q * 0.4, 0.3, s * (Z - WALK_W / 2)); if (Math.abs(q * 0.4) < Z - WALK_W) kit.b(WALK_W - 0.06, 0.004, 0.012, '#d8cdb3', s * (X - WALK_W / 2), 0.3, q * 0.4); }
  for (const s of [-1, 1]) { kit.b(2 * X - 0.1, 0.004, 0.012, '#d8cdb3', 0, 0.3, s * (Z - WALK_W / 2)); kit.b(0.012, 0.004, 2 * Z - 2 * WALK_W, '#d8cdb3', s * (X - WALK_W / 2), 0.3, 0); }
  const ground = new Mesh(kit.merge(), new MeshLambertMaterial({ vertexColors: true })); ground.receiveShadow = true; scene.add(ground);

  // ---- the models of the ring: one mesh, made again when somebody builds. A building keeps its shape and is turned by 16 degrees, so that
  // its side is seen; the corners of its ground may touch the neighbour's. An upgrade is floors: the size never changes with them.
  const built = [], floors = [], parts = [], ring = new Mesh(new BufferGeometry(), signed); ring.castShadow = ring.receiveShadow = true; scene.add(ring);
  const BIG = [1.66, 1.36, 1.66, 1.36]; // how wide a building is with its ground, near row, side, far row, side
  const build = (houses) => {
    let fresh = 0;
    tiles.forEach(({ i }) => {
      const level = houses[i] || 0; if (floors[i] === level) return; floors[i] = level; fresh++;
      const p = modelAt(i), n = side(i), o = { level, turn: n === 1 ? -0.2 : 0.2 }, g = corner(i) ? modelOf({ i }, n > 1 ? 2 : 1.62, n > 1 ? 1.6 : 1.14) : modelOf({ i }, i === 1 || i === 9 ? 1.42 : BIG[n], BIG[n], 9, o);
      g.translate(p.x, TOP + (i % 2) * 0.004, p.z); g.computeBoundingBox(); built[i] = g.boundingBox; parts[i]?.dispose(); parts[i] = g;
    });
    if (fresh) { ring.geometry.dispose(); ring.geometry = mergeGeometries(parts); }
  };
  build({}); // corners in front are smaller: behind them are the amounts of the side rows
  const deckY = 0.338;

  const town = addTown({ scene, paint, phone, still: () => reduced(), camera, view: () => ({ w: W0, h: H0, px: renderer.domElement.height, unit: H0 / (F * cam.r) }) });

  // ---- tokens
  // The stand is of one size, the figure on it is up to 0.8 high: that is what the lanes have room for.
  const troupe = createTroupe(scene, { reduced, phone }), heading = (i) => [Math.PI / 2, Math.PI, -Math.PI / 2, 0][side(i)];
  const piece = (p) => { const q = troupe.add(p.token, colors[p.id]), o = q.object; q.floor = TOP; o.userData = { tile: p.pos, step: p.pos, piece: q, token: p.token }; return o; }, tokens = players.map(piece);
  const slot = (id, i) => {
    if (i < 0) return tokens[id].position.clone(); // put aside by a check
    const here = tokens.map((t, k) => k).filter((k) => tokens[k].userData.tile === i), n = here.length, k = here.indexOf(id);
    if (corner(i)) return tilePos(i).add(V3((k - (n - 1) / 2) * 0.43, 0, place4(i).lane)).setY(TOP);
    return spot(i, zone(i).lane, (ENDS[i] ?? 0) + (k - (n - 1) / 2) * (n > 2 ? 1.2 / n : 0.62)).setY(TOP);
  };
  const slotOf = (i) => (corner(i) ? tilePos(i).add(V3(0, 0, place4(i).lane)) : spot(i, zone(i).lane));
  // three or four tokens on one space get smaller, so that all stay by their space
  const sizeOf = (id) => { const i = tokens[id].userData.tile, n = tokens.filter((t) => t.userData.tile === i).length; return tokens[id].userData.piece.size * (corner(i) ? 0.8 : [1, 1, 0.86, 0.56, 0.5][n]); };
  const settle = () => tokens.forEach((t, id) => { const q = t.userData.piece; if (q.carried || !t.visible) return; t.position.copy(slot(id, t.userData.tile)); t.scale.setScalar(sizeOf(id)); t.userData.step = t.userData.tile; if (!q.run) q.yawTo = q.resting(heading(t.userData.tile)); if (reduced()) { q.yaw = q.yawTo; q.update(0); } });
  settle(); troupe.finish();

  // ---- owners, houses, full groups: all instanced
  const flat = () => new MeshLambertMaterial({ color: '#ffffff', side: DoubleSide });
  const im = (geo, m, n) => { const o = new InstancedMesh(geo, m, n); o.castShadow = true; o.receiveShadow = true; for (let q = 0; q < n; q++) o.setMatrixAt(q, ZERO); scene.add(o); return o; };
  const pennant = new BufferGeometry(); pennant.setAttribute('position', new Float32BufferAttribute([0, 0.34, 0, 0, 0, 0, 0.4, 0.17, 0], 3)); pennant.computeVertexNormals();
  const poles = im(new CylinderGeometry(0.02, 0.02, 1.05, 6).translate(0, 0.525, 0), mat('#ffffff'), 40), flags = im(pennant, flat(), 40);

  // a flag only greets a purchase and goes away; who owns a space is said by its tag
  const flagAt = (i, e) => { const p = modelAt(i); poles.setMatrixAt(i, e ? new Matrix4().compose(p, I4, V3(1, e, 1)) : ZERO); flags.setMatrixAt(i, e ? new Matrix4().compose(p.clone().add(V3(0, 0.71 * e, 0)), new Quaternion().setFromAxisAngle(UP, (1 - e) * 9), V3(e, e, e)) : ZERO); poles.instanceMatrix.needsUpdate = flags.instanceMatrix.needsUpdate = true; };
  // a full district is seen from afar: its bar gets twice as thick
  const thick = [INK, '#ffffff'].map((q) => { const o = im(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new MeshLambertMaterial({ color: q }), 40); o.castShadow = false; return o; }); tiles.forEach((t) => thick[1].setColorAt(t.i, new Color(BARS[t.g] ?? CREAM)));
  let seen = '';
  function setOwners(owner, houses) {
    const key = JSON.stringify([owner, houses]); if (key === seen) return; seen = key;
    build(houses);
    for (const { i, g } of tiles) {
      const full = g !== undefined && owner[i] !== undefined && tiles.every((t) => t.g !== g || owner[t.i] === owner[i]);
      if (g !== undefined) thick.forEach((o, k) => { const l = [0.96, 0.92][k], w = [0.23, 0.19][k]; o.setMatrixAt(i, full ? new Matrix4().compose(spot(i, zone(i).bar), I4, side(i) % 2 ? V3(w, [0.03, 0.036][k], l * CZ) : V3(l * CW, [0.03, 0.036][k], w)) : ZERO); });

    }
    for (const o of thick) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
    dirty();
  }

  // ---- dice
  const diceMats = [2, 5, 1, 6, 3, 4].map((n) => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#fffdf6'; x.fillRect(0, 0, 128, 128); x.fillStyle = n === 1 ? '#e0452c' : INK; const P = [[], [[1, 1]], [[0, 0], [2, 2]], [[0, 0], [1, 1], [2, 2]], [[0, 0], [0, 2], [2, 0], [2, 2]], [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]], [[0, 0], [0, 1], [0, 2], [2, 0], [2, 1], [2, 2]]][n]; P.forEach(([a, b]) => { x.beginPath(); x.arc(30 + a * 34, 30 + b * 34, n === 1 ? 19 : 13, 0, 7); x.fill(); }); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return new MeshStandardMaterial({ map: t, roughness: 0.35 }); });
  const NORMAL = { 1: V3(0, 1, 0), 6: V3(0, -1, 0), 2: V3(1, 0, 0), 5: V3(-1, 0, 0), 3: V3(0, 0, 1), 4: V3(0, 0, -1) };
  const E = 0.92, dieGeo = new RoundedBoxGeometry(E, E, E, phone ? 2 : 4, 0.11);
  const dice = [0, 1].map(() => { const m = new Mesh(dieGeo, diceMats); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; });
  const rest = [V3(-E * 0.78, deckY + E / 2, -0.1), V3(E * 0.78, deckY + E / 2, 0.3)];
  const faceUp = (n, yaw) => new Quaternion().setFromAxisAngle(UP, yaw).multiply(new Quaternion().setFromUnitVectors(NORMAL[n], UP));
  const showDice = (d) => dice.forEach((m, k) => { m.position.copy(rest[k]); m.quaternion.copy(faceUp(d[k], k ? 0.45 : -0.3)); });

  // ---- highlight and coins
  const frame = (w, d) => { const k = new Kit(), e = 0.05; for (const q of [-1, 1]) k.b(w, 0.08, e, '#ffffff', 0, 0, q * (d - e) / 2).b(e, 0.08, d, '#ffffff', q * (w - e) / 2, 0, 0); const m = new Mesh(k.merge(), new MeshBasicMaterial({ color: '#ffce2e' })); m.visible = false; scene.add(m); return m; };
  const marks = { row: frame(CW, DR), side: frame(DS, CZ), corner: frame(DS, DR) };
  const coinGeo = new CylinderGeometry(0.13, 0.13, 0.04, 18), coinMat = new MeshStandardMaterial({ color: '#ffc21a', metalness: 0.35, roughness: 0.35 });

  // ---- camera
  // One logic for every distance. `zoom` is a share of the whole table: 1 is all of it, below 1 the land around opens, above 1 the spaces come near.
  // The person owns it: the three views are quick places on this way, and their own distance (`user.z`) stays through all turns.
  // Only a visit (a space that was asked for or is on sale, out of sight) moves it for a while, and then it comes back.
  const cam = { tx: 0, ty: 0, tz: 0, r: 100, polar: 0.5, az: 0, ox: 0, oy: 0 };
  let world = null, wdt = 0, shadeAt = 0, dayAt = 0.35, dawn = 0; const end = post(renderer, { board: [HX + 0.1, HZ + 0.1, -0.05, 0], phone });
  let W0 = 1, H0 = 1, pad = { top: 0, bottom: 0, left: 0, right: 0 }, mode = 'all', at = players[me]?.pos ?? 0, visit = null, glide = 0, walking = false, hold = 0;
  const AZ = 0.22, FAR = phone ? 1 / 1.45 : 1 / 1.6, user = { az: 0, z: null, dx: 0, dz: 0 }, F = 2 * Math.tan((FOV * Math.PI) / 360), soft = (v) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };
  const aimCam = (c) => {
    camera.position.set(c.tx + c.r * Math.sin(c.polar) * Math.sin(c.az), c.ty + c.r * Math.cos(c.polar), c.tz + c.r * Math.sin(c.polar) * Math.cos(c.az));
    camera.lookAt(c.tx, c.ty, c.tz); { const l = world?.lens ?? { near: 30, far: 60, fog: [10, 50] }; camera.near = Math.max(2, c.r - l.near); camera.far = c.r + l.far; scene.fog.near = c.r + l.fog[0]; scene.fog.far = c.r + l.fog[1]; }
    camera.setViewOffset(W0, H0, c.ox, c.oy, W0, H0); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  };
  const placeCam = () => { aimCam(cam); const key = Object.values(cam).map((v) => v.toFixed(4)).join() + W0 + 'x' + H0; if (key !== viewKey && !api.party?.on) { viewKey = key; onView?.(places()); } };
  let viewKey = '';
  // Where every label lies: the middle of its lower edge in pixels, the way of a line of text (ux, uy) and of a letter down (vx, vy) as the plane
  // of the board has them now, how wide and how tall it may be, and what share of it no building hides.
  const places = () => {
    const c = camera.position, px = (p) => { const q = p.clone().project(camera); return [((q.x + 1) / 2) * W0, ((1 - q.y) / 2) * H0, q.z]; }, turned = Math.abs(cam.az) > AZ + 0.02 || cam.polar > TILT[0] + 0.03, rc = turned && new Raycaster();
    return tiles.map((t) => {
      // from low a piece reaches further up the table: the words of the far row step back from its head
      const i = t.i, up = side(i) === 2 || i === 30 ? 0.95 * Math.max(0, Math.sin(cam.polar) - Math.sin(TILT[1])) : 0, p = labelAt(i).add(V3(0, 0, -up)), deep = (corner(i) ? 0.9 : side(i) % 2 ? CZ - 0.18 : side(i) ? 0.96 : 1.24) - up, wide = corner(i) ? DS : side(i) % 2 ? 1.27 : CW * 0.9625, [x, y, z] = px(p), a = px(p.clone().add(V3(0.1, 0, 0))), b = px(p.clone().add(V3(0, 0, 0.1))), u = Math.hypot(a[0] - x, a[1] - y) || 1, v = Math.hypot(b[0] - x, b[1] - y) || 1; let open = 1;
      if (turned) for (const [m, n] of [[-0.35, 0.2], [0.35, 0.2], [0, 0.5], [-0.35, 0.8], [0.35, 0.8]]) { const q = p.clone().add(V3(m * wide, 0.05, -n * deep)), to = c.clone().sub(q), far = to.length(); rc.ray.set(q, to.normalize()); if (built.some((g) => { const hit = rc.ray.intersectBox(g, V3()); return hit && hit.distanceTo(q) < far; })) open -= 0.2; }
      return { x, y, ux: (a[0] - x) / u, uy: (a[1] - y) / u, vx: (b[0] - x) / v, vy: (b[1] - y) / v, unit: u * 10 * wide, tall: v * 10 * deep, open: z > 1 ? 0 : open };
    });
  };
  const room = () => [Math.max(120, W0 - pad.left - pad.right), Math.max(120, H0 - pad.top - pad.bottom)];
  const radius = (units) => (units * H0) / (F * Math.min(...room()));
  // The whole table: the closest place from where its edge and the roofs of the far row and of the sides are all in the free part.
  // it is taken from the real buildings, with room for four floors
  const EDGE = [-1, 1].flatMap((x) => [[x * (HX + 0.66), 0.16, HZ + 0.66], [x * (HX + 0.66), 0.2, -HZ - 0.6]]).concat(built.flatMap((q, i) => [q.min.x, q.max.x].flatMap((x) => [[x, TOP, q.max.z], [x, TOP + (q.max.y - TOP) * (side(i) === 2 ? 1.08 : 0.6), side(i) === 2 ? mid([q.min.z, q.max.z]) : q.max.z]])));
  // a tall window looks at the table from higher up, so the rows of the sides get their height back; near by it is seen as from a chair, from afar as from a plane
  const TILT = [1.02, 0.76], tiltAll = () => { const [w, h] = room(); return Math.max(0.52, Math.min(TILT[1], 0.52 + (w / h - 0.7) * 0.5)); };
  let wideKey = '', wideNow; const wide = () => {
    const key = [W0, H0, ...Object.values(pad)].join(); if (key === wideKey) return wideNow; wideKey = key;
    const [w, h] = room(), polar = tiltAll(), sn = Math.sin(polar), cs = Math.cos(polar), box = (r) => { let a = 1e9, b = -1e9, t = 1e9, u = -1e9; for (const [x, y, z] of EDGE) { const k = H0 / (F * (r - (y - 0.3) * cs - z * sn)), px = x * k, py = -((y - 0.3) * sn - z * cs) * k; a = Math.min(a, px); b = Math.max(b, px); t = Math.min(t, py); u = Math.max(u, py); } return [b - a, u - t, (t + u) / 2]; };
    let lo = 12, hi = 400; for (let n = 0; n < 26; n++) { const r = (lo + hi) / 2, [bw, bh] = box(r); if (bw > w || bh > h) lo = r; else hi = r; } return wideNow = { polar, r: hi, sy: box(hi)[2] };
  };
  // near is the distance beside one's own piece, closest is one building
  const near = () => wide().r / radius(phone ? 5 : 8.5), closest = () => Math.max(near() * 1.2, wide().r / radius(phone ? 2.8 : 3.4)), clampZ = (z) => Math.max(FAR, Math.min(closest(), z)), clamp1 = (v, l) => Math.max(-l, Math.min(l, v));
  const usual = () => (mode === 'follow' ? near() : mode === 'far' ? FAR : 1), zoomNow = () => clampZ(visit?.z ?? user.z ?? usual()), turnMax = (z) => (z >= 1 ? AZ : AZ + ((1 - z) / (1 - FAR)) * (Math.PI - AZ));
  // where to look for a space: from afar at the table, near by towards the space, closest right at it. A walking piece is followed by its own place
  const lookAt = (i, z) => {
    const n = near(), k = z <= 1 ? 0 : z < n ? soft((z - 1) / (n - 1)) * (phone ? 0.86 : 0.72) : phone ? 0.86 + 0.14 * soft((z - n) / (closest() - n)) : 0.72 + 0.28 * soft((z - n) / (closest() - n)), p = tilePos(i);
    if (walking && !visit) { const q = tokens[me].position, on = tokens[me].userData.step, s = side(on); p.copy(tilePos(on)); if (!corner(on)) p.set(s % 2 ? Math.sign(q.x) * (X + DS / 2) : q.x, 0, s % 2 ? q.z : Math.sign(q.z) * (Z + DR / 2)); }
    else if (z > n) p.lerp(visit ? tilePos(i) : slotOf(i), soft((z - n) / (closest() - n)));
    return [p.x * k, p.z * k];
  };
  // the board never gets lost: the middle of the picture stays over it, the more so the further the camera is
  const goal = () => {
    if (api.party?.on) return api.party.shot(wide(), radius, (units, taken) => (units * H0) / (F * Math.max(120, H0 - taken)));
    const w = wide(), z = zoomNow(), n = near(), c = Math.max(0.25, 1 - 0.75 / z), [bx, bz] = visit ? (visit.tile === undefined ? [0, 0] : lookAt(visit.tile, z)) : mode === 'follow' ? lookAt(at, z) : [0, 0], dx = visit ? 0 : user.dx, dz = visit ? 0 : user.dz;
    const polar = z < 1 ? w.polar + (TILT[0] - w.polar) * soft((1 - z) / (1 - FAR)) : w.polar + (TILT[1] - w.polar) * soft((z - 1) / (n - 1)), lift = 1 - soft(Math.abs(Math.log(z)) / 0.45);
    return { tx: clamp1(bx + dx, Math.max(HX * c, Math.abs(bx))), ty: 0.3, tz: clamp1(bz + dz, Math.max(HZ * c, Math.abs(bz))), r: w.r / z, polar, az: clamp1(user.az, turnMax(z)), ox: (pad.right - pad.left) / 2, oy: (pad.bottom - pad.top) / 2 + w.sy * lift };
  };
  const changed = () => user.z !== null || !!user.dx || !!user.dz || Math.abs(user.az) > 0.01;
  let told = ''; const tellZoom = () => { const z = zoomNow(), x = { mode: z < 0.72 ? 'far' : mode === 'far' ? 'all' : mode, place: z < 0.8 ? 'far' : z > 1.25 ? 'follow' : 'all', changed: changed() || mode === 'far', min: z <= FAR * 1.01, max: z >= closest() * 0.99, tile: visit?.tile ?? null }, key = JSON.stringify(x); if (key !== told) { told = key; onZoom?.(x); } };

  // ---- animation clock: renders only while something moves (plus a calm 30 fps on desktop)
  const anims = new Set(); let raf = 0, last = 0, need = true, visible = true, dead = false, frames = 0, spent = 0;
  const dirty = (shadow = true) => { if (shadow) renderer.shadowMap.needsUpdate = true; need = true; kick(); };
  const kick = () => { if (!raf && visible && !document.hidden && !dead) raf = requestAnimationFrame(tick); };
  const ambient = () => !reduced() && !phone;
  // the town lives on a phone too, a little slower, and rests half a minute after the last touch or move
  let awake = 0; const wake = () => { awake = performance.now(); kick(); }, alive = () => !reduced() && (!phone || performance.now() - awake < 30000);
  function tick(t) {
    raf = 0;
    const calm = !anims.size && !world;
    if (calm && !need && !show && t - last < (phone ? 24 : 15)) return kick();
    const a0 = performance.now();
    for (const a of [...anims]) { const k = Math.min(1, (t - a.t0) / a.ms); a.f(k); if (a.shadow) renderer.shadowMap.needsUpdate = true; if (k === 1) { anims.delete(a); a.done(); } }
    troupe.update(Math.min(0.1, Math.max(0, (t - last) / 1000))); if (troupe.asked || [...anims].some((a) => !a.rests)) awake = t; town.frame(t / 1000, alive());
    wdt = reduced() ? 0 : Math.min(0.05, Math.max(0, (t - last) / 1000)); world?.frame(wdt, !rareGap); if (world && easing && !reduced() && visible) ease_(t - last); if (world && ++shadeAt % (phone ? 3 : 1) === 0) renderer.shadowMap.needsUpdate = true;
    steer(wdt || 0.016); placeCam(); fx.frame(); preview(t); end.render(scene, camera); need = false; last = t; frames++; spent += performance.now() - a0;
    if (anims.size || troupe.busy || glide || hold || alive()) kick();
  }
  let fast = false;
  const anim = (ms, f, shadow = true, rests = false) => (reduced() || fast ? (f(1), dirty(), Promise.resolve()) : new Promise((done) => { anims.add({ t0: performance.now(), ms, f, done, shadow, rests }); kick(); }));
  let flight = 0;
  // The camera runs after its goal and slows down near it, so wheel steps, held keys and a walking piece all give one smooth way.
  const steer = (dt) => {
    if (hold) { hold.t += dt; if (hold.t > 0.22) { grip(...middle(), ...middle(), Math.exp(hold.dir * dt * 1.5)); glide ||= 14; } }
    if (api.party?.on && !reduced()) glide ||= 3; // a new size or room of the window ends a glide, the party goes on
    if (!glide) return; const g = goal(), e = reduced() ? 1 : 1 - Math.exp(-glide * dt); let left = 0;
    for (const q in g) { const d = g[q] - cam[q]; cam[q] += d * e; left = Math.max(left, Math.abs(d) / (q === 'r' ? g.r : q[0] === 'o' ? 200 : q[0] === 't' ? 10 : 1)); }
    if (left < 0.0004 && !walking && !api.party?.on) { Object.assign(cam, g); glide = 0; }
  };
  const slide = (speed = 14) => { flight++; if (reduced()) { glide = 0; Object.assign(cam, goal()); } else glide = Math.max(1, speed); wake(); dirty(false); };
  const flyTo = (to, ms = 700) => { const from = { ...cam }, id = ++flight; glide = 0; to.az = from.az + Math.atan2(Math.sin(to.az - from.az), Math.cos(to.az - from.az)); return anim(ms, (k) => { if (id !== flight) return; const e = ease(k); for (const q in to) cam[q] = from[q] + (to[q] - from[q]) * e; }, false); };

  const vis = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else dirty(); };
  document.addEventListener('visibilitychange', vis);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) dirty(); else { cancelAnimationFrame(raf); raf = 0; } }); io.observe(canvas);
  const resize = () => { W0 = canvas.clientWidth || 1; H0 = canvas.clientHeight || 1; renderer.setSize(W0, H0, false); camera.aspect = W0 / H0; flight++; glide = 0; Object.assign(cam, goal()); tellZoom(); dirty(); };
  const ro = new ResizeObserver(resize); ro.observe(canvas);
  // drag turns the table, wheel or pinch zooms towards the pointer, a click names a tile
  const ptr = new Map(); let drag = null, pinch = 0;
  const ray = (x, y) => { const r = canvas.getBoundingClientRect(), rc = new Raycaster(); rc.setFromCamera(new Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera); return rc; };
  const jumpTo = () => { flight++; if (walking) glide = 6; else { glide = 0; Object.assign(cam, goal()); } dirty(false); };
  const middle = () => { const r = canvas.getBoundingClientRect(), [w, h] = room(); return [r.left + pad.left + w / 2, r.top + pad.top + h / 2]; };
  const floorAt = (c, x, y) => { aimCam(c); const o = ray(x, y).ray, t = (0.3 - o.origin.y) / o.direction.y; return t > 0 && t < 400 ? [o.origin.x + o.direction.x * t, o.origin.z + o.direction.z * t] : null; };
  // The point of the ground under (x, y) goes under (x1, y1), `f` times nearer. All ways to zoom and to move over the board are this one.
  const grip = (x, y, x1, y1, f) => {
    if (visit) { const g = goal(); user.z = zoomNow(); visit = null; const q = goal(); user.dx += g.tx - q.tx; user.dz += g.tz - q.tz; } // the person takes the camera over
    const z0 = zoomNow(), z = clampZ(z0 * f), g0 = goal(), a = floorAt(g0, x, y); if (z !== z0) user.z = z;
    for (let n = 0; a && n < 2; n++) { const b = floorAt(goal(), x1, y1); if (!b) break; user.dx += a[0] - b[0]; user.dz += a[1] - b[1]; }
    // what the limits took away is not kept
    { const g = goal(), dx = user.dx, dz = user.dz; user.dx = user.dz = 0; const q = goal(); user.dx = Math.abs(g.tx - q.tx) < 1e-3 ? 0 : g.tx - q.tx; user.dz = Math.abs(g.tz - q.tz) < 1e-3 ? 0 : g.tz - q.tz; if (!isFinite(user.dx + user.dz)) { user.dx = dx; user.dz = dz; } }
    if (Math.abs(z / usual() - 1) < 0.012 && f !== 1) user.z = null; aimCam(cam); tellZoom();
  };
  // a trackpad pinch comes as a wheel with Ctrl and in small steps
  const wheel = (e) => { e.preventDefault(); grip(e.clientX, e.clientY, e.clientX, e.clientY, Math.exp(-Math.max(-160, Math.min(160, e.deltaY * (e.deltaMode ? 30 : 1))) * (e.ctrlKey ? 0.01 : 0.0015))); slide(); };
  let space = false, armed = false; const menuOff = (e) => e.preventDefault();
  const two = () => { const [a, b] = [...ptr.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const down = (e) => { wake(); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptr.size === 2) { drag = null; pinch = two(); } else drag = { x: e.clientX, y: e.clientY, az: cam.az, moved: 0, slop: e.pointerType === 'touch' ? 10 : 4, pan: e.button === 2 || space }; };
  // A thing of the town answers only where nothing of the game is: not on the dice, not on a space, not behind a building of the ring.
  // A thing of the world around answers after them all: not over the board and not behind its buildings.
  const covered = (rc) => rc.intersectObject(base)[0] || rc.intersectObjects(dice)[0] || built.some((b) => rc.ray.intersectsBox(b));
  const onGame = (e) => { const rc = ray(e.clientX, e.clientY), { origin: o, direction: d } = rc.ray, k = (TOP - o.y) / d.y; return covered(rc) || Math.abs(o.x + d.x * k) < HX && Math.abs(o.z + d.z * k) < HZ; };
  const under = (e) => { const c = canvas.getBoundingClientRect(), rc = ray(e.clientX, e.clientY); if (covered(rc)) return null; return town.pick(e.clientX - c.left, e.clientY - c.top, e.pointerType === 'touch'); };
  const point = (e) => { if (ptr.size || e.pointerType === 'touch') return; const on = e.target === canvas, t = on ? under(e) : null; canvas.style.cursor = t || on && armed && ray(e.clientX, e.clientY).intersectObjects(dice)[0] || on && !onGame(e) && world.pick(ray(e.clientX, e.clientY).ray) ? 'pointer' : ''; if (town.hover(t)) dirty(false); };
  const move = (e) => {
    point(e);
    if (!ptr.has(e.pointerId)) return; ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptr.size === 2) { const t = two(); grip(pinch.x, pinch.y, t.x, t.y, t.d / pinch.d); pinch = t; jumpTo(); return; }
    if (!drag) return; drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.x, e.clientY - drag.y));
    if (drag.moved <= drag.slop) return;
    if (drag.pan) { grip(drag.px ?? drag.x, drag.py ?? drag.y, e.clientX, e.clientY, 1); drag.px = e.clientX; drag.py = e.clientY; jumpTo(); return; }
    const lim = turnMax(zoomNow()); user.az = clamp1(drag.az - (e.clientX - drag.x) * 0.004, lim); if (Math.abs(user.az) < 0.012) user.az = 0; cam.az = user.az; tellZoom(); if (!glide) jumpTo(); else dirty(false);
  };
  const upE = (e) => { if (drag && ptr.has(e.pointerId) && drag.moved <= drag.slop && !drag.pan && e.type === 'pointerup') { const rc = ray(e.clientX, e.clientY), h = rc.intersectObject(base)[0]; if (armed && rc.intersectObjects(dice)[0]) onDice?.(); else if (h) onTile?.(h.instanceId); else { const t = under(e); if (t) { onTown?.(town.poke(t)); dirty(false); } else if (!onGame(e) && world.click(ray(e.clientX, e.clientY).ray)) dirty(); } } ptr.delete(e.pointerId); drag = null; };
  canvas.addEventListener('contextmenu', menuOff); canvas.addEventListener('pointerdown', down); canvas.addEventListener('wheel', wheel, { passive: false }); addEventListener('pointermove', move); addEventListener('pointerup', upE); addEventListener('pointercancel', upE);

  // The building of the open card turns: it is drawn into a corner of the same canvas and copied to the card, so one context is enough.
  let show = null, rareGap = [20, 40], slow = 16, seen60 = 0, level = 3, easing = true;
  // on a weak video card the picture gives up a little at a time: density 1.5, then the soft shades, then density 1
  const ease_ = (ms) => { if (ms > 250) return; slow += (ms - slow) * 0.03; if (++seen60 < 120 || slow < 30 || !level) return; level--; seen60 = 0; slow = 16; if (level === 1) end.look.uAO.value = 0; else { ratio = Math.min(ratio, level ? 1.5 : 1); renderer.setPixelRatio(ratio); renderer.setSize(W0, H0, false); } };
  const light = () => { const d = world.day(dayAt); sun.position.set(...d.sun).setLength(45); sun.color.copy(d.sunC); sun.intensity = d.sunI; hemi.color.copy(d.hemiS); hemi.groundColor.copy(d.hemiG); hemi.intensity = d.hemiI; amb.intensity = d.amb; scene.fog.color.copy(d.fog); renderer.setClearColor(d.fog, 1); end.look.uVig.value = d.vig; end.look.uLift.value.set(...d.lift); dirty(); };
  const preview = (t) => {
    if (!show) return; const { ctx, st } = show, k = Math.min(1, canvas.width / show.w, canvas.height / show.h), w = Math.floor(show.w * k), h = Math.floor(show.h * k); // the card may be larger than the board's canvas: then it is drawn smaller and stretched
    const q = renderer.getPixelRatio(), first = !show.done; show.done = true; st.aim(reduced() ? 0.24 : 0.24 + Math.sin((t - show.t0) / 1900) * 0.3); // to and fro: the front with its sign is always in sight
    renderer.setViewport(0, 0, w / q, h / q); renderer.setScissor(0, 0, w / q, h / q); renderer.setScissorTest(true); if (first) renderer.shadowMap.needsUpdate = true; renderer.render(st.sc, st.cam);
    ctx.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, show.w, show.h); renderer.setScissorTest(false); renderer.setViewport(0, 0, W0, H0); if (first) { renderer.shadowMap.needsUpdate = true; }
  };
  const tone = (t) => (t.type === 'street' ? BARS[t.g] : PLACE[t.type] ?? '#8fb4c4'), stage = (t, wide, level = 0) => cardStage({ a: tone(t), wide, m: new Mesh(modelOf(t, 1.7, 1.5, 1.5, { level }), signed), paint, sun: cardSun });
  const api = {
    // a 2D canvas of a card and the space it tells about; null stops it
    show(out, i, level = 0) {
      if (show) { show.st.dispose(); show = null; } if (!out) return;
      show = { ctx: out.getContext('2d'), st: stage(tiles[i], out.width / out.height, level), w: out.width, h: out.height, t0: performance.now() }; dirty();
    },
    // ---- the world around the board
    // 0 is morning, 1 is evening; `ms` lets the light change slowly
    day(t, ms = 0) { const a = dayAt, id = ++dawn; if (!ms) { dayAt = t; light(); return; } return anim(ms, (k) => { if (id !== dawn) return; dayAt = a + (t - a) * ease(k); light(); }); },
    worldEvent(kind, i, color) { if (reduced() || fast) return; const p = i === undefined ? V3(0, 0, 0) : tilePos(i); world.event(kind, { x: p.x, z: p.z, color }); dirty(); },
    get world() { return world; }, get detail() { return level; }, get post() { return end; },
    // seconds between the rare events, [from, to]; null switches them off. What answers the game or a press always plays
    set rare(gap) { rareGap = gap; if (gap) world.rareEvery(gap); }, set easing(on) { easing = on; },
    // a flight over the world that ends in the person's own view; any call of skipIntro ends it at once
    async intro(ms = 9500) {
      if (reduced() || !world?.intro) return; const K = Math.tan((FOV * Math.PI) / 360), pts = world.intro.map(({ size, ...p }) => ({ ox: 0, oy: 0, ...p, r: size / K })), id = ++flight, n = pts.length; Object.assign(cam, pts[0]);
      await anim(ms, (k) => { if (id !== flight) return; const e = k < 0.12 ? (k * k) / 0.24 : k > 0.88 ? 0.88 - (1 - k) ** 2 / 0.24 : k - 0.06, u = (e / 0.88) * n, i = Math.min(n - 1, Math.floor(u)), t = u - i, at = (j) => (j >= n ? { ...goal() } : pts[Math.max(0, j)]), [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; for (const q in b) { const m1 = (c[q] - a[q]) / 2, m2 = (d[q] - b[q]) / 2; cam[q] = (2 * t ** 3 - 3 * t * t + 1) * b[q] + (t ** 3 - 2 * t * t + t) * m1 + (3 * t * t - 2 * t ** 3) * c[q] + (t ** 3 - t * t) * m2; } if (k === 1) Object.assign(cam, goal()); }, false);
    },
    skipIntro() { return flyTo(goal(), 600); },
    // the piece of a bankrupt seat: gone, and nobody makes room for it or goes round it
    leaveBoard(id) { const o = tokens[id]; o.userData.piece.finish(); o.visible = false; o.userData.tile = o.userData.step = -1; settle(); dirty(); },
    // the pieces were dealt anew before the first turn
    recast() { players.forEach((p, id) => { if (tokens[id].userData.token === p.token) return; troupe.remove(tokens[id].userData.piece); tokens[id] = piece(p); }); settle(); troupe.finish(); dirty(); },
    // the person may throw by a click on the dice; hop() draws the eye to them
    set armed(on) { armed = on; },
    // It comes by itself every few seconds, so it neither wakes a scene that rests nor keeps one awake
    async hop() { if (!alive()) return; await anim(620, (t) => dice.forEach((m, k) => { const u = Math.max(0, Math.min(1, t * 1.25 - k * 0.25)); m.position.y = rest[k].y + Math.abs(Math.sin(u * Math.PI * 2)) * 0.34 * (1 - u * 0.6); }), true, true); },
    // for speech: where a piece stands and its head on the screen
    tileOf: (id) => tokens[id].userData.tile,
head(id) { placeCam(); const o = tokens[id], at = (y, z) => { const p = o.position.clone().add(V3(0, y, z)).project(camera); return [((p.x + 1) / 2) * W0, ((1 - p.y) / 2) * H0]; }, [x, y] = at(0.62 * o.scale.x, 0), [, foot] = at(0, 0.3); return { x, y, foot }; },

    // the dice on the screen, so that a line of the town keeps away from them
    diceBox() { const q = dice.flatMap((m) => [[-0.75, 0.6], [0.75, -0.6]].map(([a, b]) => m.position.clone().add(V3(a, b, 0)).project(camera))); return [Math.min(...q.map((p) => ((p.x + 1) / 2) * W0)), Math.min(...q.map((p) => ((1 - p.y) / 2) * H0)), Math.max(...q.map((p) => ((p.x + 1) / 2) * W0)), Math.max(...q.map((p) => ((1 - p.y) / 2) * H0))]; },
    // for checks: milliseconds of a whole frame, waiting for the GPU; `moving` redraws the shadows too, as while dice or pieces move
    cost(n, moving) { const gl = renderer.getContext(), px = new Uint8Array(4), a = []; for (let k = 0; k < n; k++) { const t = performance.now(); if (moving) renderer.shadowMap.needsUpdate = true; town.frame(performance.now() / 1000 + k * 0.016, true); placeCam(); fx.frame(); world?.frame(0.016, true); end.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); a.push(performance.now() - t); } a.sort((x, y) => x - y); return [a[n >> 1], a[Math.floor(n * 0.95)]].map((v) => +v.toFixed(1)); },
    // for checks: the box of every piece on the screen, from its real points; `lay` puts pieces on spaces, `aim` turns and zooms like a person
    pieces(tall = 1) { placeCam(); scene.updateMatrixWorld(true); return tokens.map((o) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; o.traverse((m) => { if (!m.isMesh) return; const q = m.geometry.attributes.position, st = Math.max(1, Math.floor(q.count / 700)); for (let k = 0; k < q.count; k += st) { const p = m.getVertexPosition(k, V3()); if (p.y > 0.1) p.y *= tall; p.applyMatrix4(m.matrixWorld).project(camera), px = ((p.x + 1) / 2) * W0, py = ((1 - p.y) / 2) * H0; a = Math.min(a, px); b = Math.max(b, px); c = Math.min(c, py); d = Math.max(d, py); } }); return [a, c, b, d]; }); },
    lay(list) { tokens.forEach((t, k) => { t.userData.tile = list[k]; t.visible = list[k] !== null; if (list[k] === null) t.userData.tile = -1; }); tokens.forEach((t, id) => { if (list[id] !== null) { t.position.copy(slot(id, list[id])); t.scale.setScalar(sizeOf(id)); const q = t.userData.piece; q.yaw = q.yawTo = q.resting(heading(list[id])); q.finish(); } }); dirty(); },
    aim(az, zoom, tile) { if (tile !== undefined) at = tile; visit = null; Object.assign(user, { az, z: zoom === 1 ? null : usual() * zoom, dx: 0, dz: 0 }); walking = false; jumpTo(); placeCam(); tellZoom(); },
    limits: () => ({ az: AZ, zoom: [FAR / usual(), closest() / usual()], usual: usual(), near: near() }),
    // for checks: the four corners of the colour bar of every space on the screen
    bars() { placeCam(); return tiles.map(({ i }) => { if (corner(i)) return null; const s = side(i) % 2, m = zone(i).bar, [w, d] = s ? [0.07, CZ * 0.46] : [CW * 0.46, 0.07], c = spot(i, m); return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, z]) => { const p = c.clone().add(V3(x, 0, z)).project(camera); return [((p.x + 1) / 2) * W0, ((1 - p.y) / 2) * H0]; }); }); },
    // the box of every building on the screen
    boxes() { placeCam(); return tiles.map((t) => { const g = built[t.i]; let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const x of [g.min.x, g.max.x]) for (const y of [g.min.y, g.max.y]) for (const z of [g.min.z, g.max.z]) { const p = V3(x, y, z).project(camera), px = ((p.x + 1) / 2) * W0, py = ((1 - p.y) / 2) * H0; a = Math.min(a, px); b = Math.max(b, px); c = Math.min(c, py); d = Math.max(d, py); } return [a, c, b, d].map(Math.round); }); },
    setPad(p, soft) { pad = { ...pad, ...p }; tellZoom(); if (soft) { if (glide) return; return flyTo(goal(), 400); } flight++; glide = 0; Object.assign(cam, goal()); dirty(false); },
    sync(S) { setOwners(S.owner, S.houses); },
    showDice(d) { showDice(d); dirty(); },
    async roll(d, quick) {
      if (fast) { showDice(d); dirty(); return; }
      const from = [V3(-2.6, 3.4, 5.2), V3(-1.4, 3.9, 5.8)], end = dice.map((_, k) => faceUp(d[k], (k ? 0.45 : -0.3) + (Math.random() - 0.5) * 0.5));
      const throwDie = (m, k) => { const dir = rest[k].clone().sub(from[k]).setY(0).normalize(), ax = V3(dir.z, 0, -dir.x); const ax2 = ax.clone().applyAxisAngle(UP, k ? 0.5 : -0.4);
        return anim((quick ? 480 : 950) + k * 120, (t) => { const h = 1 - (1 - t) ** 2.1; m.position.lerpVectors(from[k], rest[k], h); const b = t < 0.42 ? 1 - (t / 0.42) ** 2 : t < 0.72 ? 0.32 * (1 - ((t - 0.57) / 0.15) ** 2) : t < 0.9 ? 0.09 * (1 - ((t - 0.81) / 0.09) ** 2) : 0; m.position.y = rest[k].y + b * 3; m.quaternion.setFromAxisAngle(ax2, -(1 - h) * Math.PI * 5).multiply(end[k]); }); };
      await Promise.all(dice.map(throwDie));
    },
    // `speed` 1 is the usual step; the game gives it for the bots
    async move(who, path, speed = 1) {
      const o = tokens[who], q = o.userData.piece, lead = who === me && mode === 'follow', to = path.at(-1);
      if (lead) { visit = null; user.dx = user.dz = 0; tellZoom(); } else if (who === me) api.leave();
      if (reduced() || fast) { o.userData.tile = to; settle(); if (who === me) { at = to; if (lead) jumpTo(); } dirty(); return; }
      const start = o.userData.tile, from = o.position.clone(), s0 = o.scale.x; o.userData.tile = to; const s1 = q.size;
      const r = boardRoute({ from, start, path, slot: (i, last) => (last ? slot(who, i) : slotOf(i)), busy: (i) => tokens.some((t, k) => k !== who && t.userData.tile === i) });
      if (lead) { walking = true; slide(5); } dirty();
      await Promise.all([q.move(r.points, { pace: paceOf(path.length) * speed, yaw: heading(to), onMark: (n) => { const i = r.tileAt(n); if (i !== undefined) { if (i !== start && o.userData.step !== i) onStep?.(who); o.userData.step = i; } } }), anim(260, (t) => o.scale.setScalar(s0 + (s1 - s0) * ease(t)))]);
      if (who === me) { walking = false; if (o.userData.tile === to) { at = to; if (lead) slide(5); } } if (fast) return;
      // those who share the space make room for each other
      const others = tokens.map((t) => [t.position.clone(), t.scale.x]);
      await anim(200, (t) => tokens.forEach((q, id) => { q.position.lerpVectors(others[id][0], slot(id, q.userData.tile), ease(t)); q.scale.setScalar(others[id][1] + (sizeOf(id) - others[id][1]) * ease(t)); }));
      settle();
    },
    // the tow truck takes a piece to the pound; the promise is kept when the piece stands there
    async tow(who, speed = 1) {
      if (fast) return api.jump(who, 10);
      const o = tokens[who], from = o.position.clone(), start = o.userData.tile; o.userData.tile = o.userData.step = 10; const to = slot(who, 10);
      if (who === me) { at = 10; if (mode === 'follow') { visit = null; user.dx = user.dz = 0; tellZoom(); flyTo(goal(), 3200 / speed); } else api.leave(); }
      dirty(); await troupe.tow(o.userData.piece, [from, ...towRoute(from, to, start).slice(1)], { pace: 2.2 * speed, yaw: heading(10) }); settle(); dirty();
    },
    jump(who, i, speed) { if (i === 10 && tokens[who].userData.tile === 30 && !fast && !reduced()) return api.tow(who, speed); tokens[who].userData.tile = i; settle(); if (who === me) { at = i; if (mode === 'follow') { visit = null; user.dx = user.dz = 0; tellZoom(); flyTo(goal()); } else api.leave(); } dirty(); },
    highlight(i) { for (const k in marks) marks[k].visible = false; if (i !== null) { const p = tilePos(i), m = marks[i % 10 === 0 ? 'corner' : Math.floor(i / 10) % 2 ? 'side' : 'row']; m.position.set(p.x, TOP + 0.03, p.z); m.visible = true; } dirty(false); },
    async raiseFlag(i, S) { if (!fast) tokens[S.owner[i]].userData.piece.play('buy'); setOwners(S.owner, S.houses); flags.setColorAt(i, new Color(colors[S.owner[i]])); flags.instanceColor.needsUpdate = true; poles.computeBoundingSphere(); flags.computeBoundingSphere(); await anim(900, (t) => flagAt(i, t < 0.4 ? 1 - (1 - t / 0.4) ** 3 : t < 0.75 ? 1 : t < 1 ? (1 - t) * 4 : 0)); },
    async pay(from, to, n = 7) {
      const a = tokens[from].position.clone(), b = to === null ? V3(0, 0.6, 0.2) : tokens[to].position.clone(); if (reduced() || fast) return;
      await Promise.all(Array.from({ length: n }, async (_, k) => { await new Promise((r) => setTimeout(r, k * 70)); if (fast) return; const c = new Mesh(coinGeo, coinMat); c.castShadow = true; scene.add(c); await anim(650, (t) => { c.position.lerpVectors(a, b, ease(t)); c.position.y = 0.6 + Math.sin(Math.PI * t) * (1.6 + (k % 3) * 0.25); c.rotation.set(t * 9 + k, 0, t * 5); }); scene.remove(c); dirty(); }));
    },
    // ---- the person's camera. A quick view forgets their own turn, distance and place; pressing it again too
    setMode(m) { mode = m; if (tokens[me]?.visible) at = tokens[me].userData.tile; visit = null; Object.assign(user, { az: 0, z: null, dx: 0, dz: 0 }); tellZoom(); return flyTo(goal()); },
    // the third button: from the land back to the table, else back to the usual distance of the same view
    usualView() { return api.setMode(mode === 'far' ? 'all' : mode); },
    zoomBy(f) { grip(...middle(), ...middle(), f); slide(9); },
    // a held button: one step at once, then on and on until 0
    holdZoom(dir) { if (dir) { api.zoomBy(dir > 0 ? 1.22 : 1 / 1.22); hold = { dir, t: 0 }; } else hold = 0; },
    // arrows: a part of what is seen
    pan(x, y) { const [cx, cy] = middle(), [w, h] = room(), q = Math.min(w, h) * 0.14; grip(cx + x * q, cy + y * q, cx, cy, 1); slide(9); },
    set space(on) { space = on; canvas.style.cursor = on ? 'move' : ''; },
    get dragging() { return !!drag?.pan; },
    // A space was asked for or is on sale: the camera goes to it only if it is out of sight, or if the table is a small thing in the land. leave() brings back the person's own view
    reveal(i) {
      const g = goal(), z = zoomNow(); let to = null; if (z < 0.8) to = { z: 1 }; else { aimCam(g); const p = places()[i], m = 30, out = p.x < pad.left + m || p.x > W0 - pad.right - m || p.y < pad.top + m || p.y > H0 - pad.bottom - m; aimCam(cam); if (out && z > 1.05) to = { z, tile: i }; }
      if (!to) return; visit = to; tellZoom(); return flyTo(goal());
    },
    leave() { if (!visit) return; visit = null; tellZoom(); return flyTo(goal()); },
    // finishes what is moving and plays nothing until it is switched off
    setFast(on) { fast = on; if (on) { walking = false; troupe.finish(); settle(); tokens.forEach((t) => t.userData.piece.finish()); for (const a of [...anims]) { a.f(1); a.done(); } anims.clear(); dirty(); } },
    camera: () => ({ ...cam, mode, zoom: zoomNow(), visit: !!visit }),
    // pictures for the cards: the same model on the same ground, without the neighbours, 8 in a row
    thumbs(w = 372, h = 212) {
      const out = document.createElement('canvas'); out.width = w * 8; out.height = h * 5; const x = out.getContext('2d');
      renderer.setPixelRatio(1); renderer.setSize(w * 2, h * 2, false);
      tiles.forEach((t) => { const st = stage(t, w / h); st.aim(0.24); renderer.shadowMap.needsUpdate = true; renderer.render(st.sc, st.cam); x.drawImage(canvas, (t.i % 8) * w, Math.floor(t.i / 8) * h, w, h); st.dispose(); });
      return out.toDataURL('image/webp', 0.8);
    },
    // where each tile is on the picture, in per cent: used once to build the static fallback
    project() { placeCam(); camera.updateMatrixWorld(); return { pts: tiles.map((t) => { const p = slotOf(t.i).project(camera); return [+((p.x + 1) * 50).toFixed(2), +((1 - p.y) * 50).toFixed(2)]; }), labels: places().map((p, i) => [+(((p.x - (side(i) % 2 && !corner(i) ? (p.vx * p.tall * 0.3) / (CZ - 0.18) : 0)) / W0) * 100).toFixed(2), +((p.y / H0) * 100).toFixed(2), +((p.unit / W0) * 100).toFixed(3), +((p.tall / W0) * 100).toFixed(3)]) }; },
    // `bare` is without the dice: the page without WebGL draws its own
    shot(type, q, bare) { dice.forEach((m) => { m.visible = !bare; }); renderer.shadowMap.needsUpdate = true; placeCam(); world?.frame(0, true); end.render(scene, camera); return canvas.toDataURL(type, q); },
    stats() { const s = { frames, cpuMs: +(spent / Math.max(1, frames)).toFixed(2), calls: end.info?.calls ?? 0, triangles: end.info?.triangles ?? 0, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, ratio, running: !!raf }; frames = spent = 0; return s; },
    dispose() {
      api.party.stop(); dead = true; troupe.dispose(); cancelAnimationFrame(raf); world.dispose(); end.dispose(); anims.forEach((a) => a.done()); anims.clear(); io.disconnect(); ro.disconnect(); document.removeEventListener('visibilitychange', vis); removeEventListener('pointermove', move); removeEventListener('pointerup', upE); removeEventListener('pointercancel', upE);
      const ms = new Set(); scene.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); [].concat(o.material ?? []).forEach((m) => ms.add(m)); }); coinGeo.dispose(); coinMat.dispose();
      ms.forEach((m) => { m.map?.dispose(); m.dispose(); }); sun.shadow.map?.dispose(); renderer.dispose(); renderer.forceContextLoss();
    },
  };
  const fx = addFx(api, { scene, renderer, camera, sun, tiles, players, colors, phone, reduced, tokens, dice, rest, faceUp, tilePos, modelAt, size, deckY, anim, dirty, ambient, garland: null, flags, TOP, lawn: null });
  // the town hears what happens in the game from the calls the scene gets anyway
  town.join(fx);
  { const { raiseFlag, pay, tow, sync, setFast } = api; let floorsNow = null, was = {}, skip = false; const tell = (name, color, i) => { if (skip) return; wake(); if (name !== 'rent') api.worldEvent(name, i, color); const t = town.event(name, color); if (t && Math.random() < 0.6) onTown?.(t); };
    api.raiseFlag = (i, S) => { tell('buy', colors[S.owner[i]], i); return raiseFlag(i, S); }; api.pay = (a, b, n) => { if (b !== null) tell('rent'); return pay(a, b, n); }; api.tow = (who, speed) => { tell('tow', colors[who], 30); return tow(who, speed); };
    api.sync = (S) => { const n = Object.values(S.houses).reduce((a, b) => a + b, 0); if (floorsNow !== null && n > floorsNow) tell('floor', undefined, Object.keys(S.houses).find((i) => S.houses[i] > (was[i] || 0))); floorsNow = n; was = { ...S.houses }; return sync(S); }; api.setFast = (on) => { skip = on; return setFast(on); }; api.town = town; }
  addParty(api, { scene, tokens, anim, dirty, reduced, phone, TOP, deck: fx.deck, settle, dice, colors, camera, screen: () => [W0, H0], begin: (speed) => { flight++; if (speed && !reduced()) glide = speed; else { glide = 0; Object.assign(cam, goal()); if (api.party.on && !reduced()) glide = 3; } wake(); dirty(); } });
  world = createUkraine({ phone, reduced, renderer, scene }); scene.add(world.root); end.look.uDof.value = world.lens.dof ?? 0.7; light(); showDice([2, 5]); resize(); wake(); placeCam();
  return api;
}
