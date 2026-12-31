// Motion on top of the table scene. It decides nothing: it watches what the scene already plays and adds weight, dust, light and life.
// Joined by three lines in table-scene.js: the import, `fx.frame(t)` before the render and `addFx(...)` before the return.
import {
  BufferGeometry, CanvasTexture, Color, DynamicDrawUsage, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial,
  DoubleSide, PlaneGeometry, Points, Quaternion, ShaderMaterial, SRGBColorSpace, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const V = (x, y, z) => new Vector3(x, y, z), UP = V(0, 1, 0), I4 = new Quaternion();
const back = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2; // grows past its size and comes back
const PUFF = 0, PAPER = 1;
export function addFx(api, x) {
  const { scene, renderer, tiles, colors, tokens, dice, rest, faceUp, tilePos, modelAt, size: sizeOf, deckY, anim, dirty, reduced, phone, TOP } = x;
  let fast = false, now = 0; const T0 = performance.now(), clock = () => (performance.now() - T0) / 1000, quiet = () => fast || reduced();
  const rnd = (a, b) => a + Math.random() * (b - a);

  // ---- particles: one draw call; the whole flight is computed on the GPU from its start, so a frame costs nothing here
  const N = phone ? 160 : 420, pg = new BufferGeometry(), attr = {};
  for (const [k, n] of [['position', 3], ['aVel', 3], ['aCol', 3], ['aTime', 4], ['aPhys', 4]]) pg.setAttribute(k, attr[k] = new Float32BufferAttribute(new Float32Array(N * n), n).setUsage(DynamicDrawUsage));
  const pm = new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uNow: { value: 0 }, uH: { value: 1 } },
    vertexShader: `attribute vec3 aVel, aCol; attribute vec4 aTime, aPhys; uniform float uNow, uH; varying vec3 vCol; varying vec3 vK;
      void main(){ float t = uNow - aTime.x, k = t / max(aTime.y, .001); vCol = aCol; vK = vec3(aTime.z, aTime.w + t * 7., k);
        float d = aPhys.z, m = (1. - exp(-d * t)) / d; vec3 p = position + aVel * m; p.y -= aPhys.y * t * t * .5; if (p.y < aPhys.w) p.y = aPhys.w;
        vec4 v = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v;
        float s = aTime.z < .5 ? smoothstep(0., .25, k) * (1. - smoothstep(.45, 1., k)) : 1. - smoothstep(.72, 1., k);
        gl_PointSize = k < 0. || k > 1. ? 0. : aPhys.x * s * projectionMatrix[1][1] * uH * .5 / gl_Position.w;
        if (k < 0. || k > 1.) gl_Position = vec4(2., 2., 2., 1.); }`,
    fragmentShader: `varying vec3 vCol; varying vec3 vK;
      void main(){ vec2 q = gl_PointCoord - .5; vec3 c = vCol;
        if (vK.x > .5 && vK.x < 1.5) { float a = vK.y, s = sin(a), o = cos(a); q = mat2(o, -s, s, o) * q; if (abs(q.x) > .42 || abs(q.y) > .26 * abs(cos(a * 1.7)) + .04) discard; c *= .82 + .18 * step(0., cos(a * 1.7)); }
        else { float r = length(q); if (r > .5) discard; if (vK.x < .5) c *= 1. - .1 * step(.33, length(q + vec2(.1, .1))); }
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const cloud = new Points(pg, pm); cloud.frustumCulled = false; cloud.visible = false; scene.add(cloud);
  let head = 0, busyTill = 0, keepTill = 0; const col = new Color();
  const put = (kind, p, v, color, { delay = 0, life = 0.6, size = 0.14, g = 0, drag = 1.5, floor = -9 } = {}) => {
    const q = head++ % N, t = clock() + delay; col.set(color);
    attr.position.setXYZ(q, p.x, p.y, p.z); attr.aVel.setXYZ(q, v.x, v.y, v.z); attr.aCol.setXYZ(q, col.r, col.g, col.b); attr.aTime.setXYZW(q, t, life, kind, rnd(0, 6.28)); attr.aPhys.setXYZW(q, size, g, drag, floor);
    for (const k in attr) attr[k].needsUpdate = true; busyTill = Math.max(busyTill, t + life);
  };
  // Keeps the render running until the last particle is gone.
  const keep = () => { const left = busyTill - clock(); if (left > 0 && busyTill > keepTill) { keepTill = busyTill; anim(left * 1000 + 40, () => {}, false); } };
  const dust = (p, n, color, r = 0.9, size = 0.17) => { if (quiet()) return; for (let k = 0; k < n; k++) { const a = (k / n) * 6.28 + rnd(-0.3, 0.3); put(PUFF, V(p.x + Math.cos(a) * 0.12, p.y + 0.05, p.z + Math.sin(a) * 0.12), V(Math.cos(a) * r, 0.5, Math.sin(a) * r), color, { life: rnd(0.34, 0.5), size: size * rnd(0.7, 1.2), drag: 5 }); } keep(); };
  const paper = (p, n, list, delay = 0, up = 4.4) => { if (quiet()) return; for (let k = 0; k < (phone ? n >> 1 : n); k++) { const a = rnd(0, 6.28), r = rnd(0.3, 1.5); put(PAPER, V(p.x, p.y + 0.3, p.z), V(Math.cos(a) * r, rnd(0.65, 1) * up, Math.sin(a) * r), list[k % list.length], { delay: delay + rnd(0, 0.08), life: rnd(0.7, 1.1), size: rnd(0.17, 0.26), g: 5.5, drag: 1.4, floor: TOP + 0.03 }); } keep(); };

  // ---- a frame of light that runs out from a space: "it happened here"
  const pulseGeo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const pulses = Array.from({ length: 4 }, () => { const m = new Mesh(pulseGeo, new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uC: { value: new Color() }, uK: { value: 0 }, uS: { value: V(1, 1, 0) } },
    vertexShader: 'varying vec2 vP; uniform vec3 uS; void main(){ vP = position.xz * (uS.xy + 1.6); vec3 p = vec3(vP.x, 0., vP.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }',
    fragmentShader: 'varying vec2 vP; uniform vec3 uC, uS; uniform float uK; void main(){ vec2 q = abs(vP) - uS.xy * .5 + .1; float d = length(max(q, 0.)) - .1 + min(max(q.x, q.y), 0.), at = uK * .6, w = .13 * (1. - uK) + .015; float a = 1. - smoothstep(w, w + .02, abs(d - at)); if (a < .02) discard; gl_FragColor = vec4(uC, a * (1. - uK * uK));\n#include <colorspace_fragment>\n}' })); m.visible = false; m.frustumCulled = false; scene.add(m); return m; });
  let pulseAt = 0;
  const pulse = (i, color, delay = 0, ms = 750) => {
    if (quiet()) return; const m = pulses[pulseAt++ % pulses.length], u = m.material.uniforms, p = tilePos(i), run = m.userData.run = {}, total = delay + ms;
    u.uC.value.set(color); u.uS.value.set(...sizeOf(i), 0); m.position.set(p.x, TOP + 0.02, p.z);
    anim(total, (k) => { if (m.userData.run !== run) return; const q = (k * total - delay) / ms; m.visible = q > 0 && q < 1; u.uK.value = 1 - (1 - Math.max(0, q)) ** 2; }, false);
  };

  // ---- dice: bigger, one material for both (was six each), thrown with one gravity and four falls
  dice[0].geometry.computeBoundingBox(); const D0 = dice[0].geometry.boundingBox.max.y * 2, D = Math.max(D0, 0.9), atlas = document.createElement('canvas'), FACE = [2, 5, 1, 6, 3, 4]; atlas.width = 768; atlas.height = 512;
  { const g = atlas.getContext('2d'); g.fillStyle = '#fffdf6'; g.fillRect(0, 0, 768, 512);
    const P = [[], [[1, 1]], [[0, 0], [2, 2]], [[0, 0], [1, 1], [2, 2]], [[0, 0], [0, 2], [2, 0], [2, 2]], [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]], [[0, 0], [0, 1], [0, 2], [2, 0], [2, 1], [2, 2]]];
    FACE.forEach((n, q) => { g.fillStyle = n === 1 ? '#d23a22' : '#12323b'; for (const [a, b] of P[n]) { g.beginPath(); g.arc((q % 3) * 256 + 62 + a * 66, Math.floor(q / 3) * 256 + 62 + b * 66, n === 1 ? 44 : 29, 0, 7); g.fill(); } }); }
  const dg = new RoundedBoxGeometry(D, D, D, phone ? 2 : 4, D * 0.145), uv = dg.attributes.uv;
  dg.groups.forEach((r, q) => { for (let k = r.start; k < r.start + r.count; k++) uv.setXY(k, ((q % 3) + Math.min(0.99, Math.max(0.01, uv.getX(k)))) / 3, 1 - (Math.floor(q / 3) + 1 - Math.min(0.99, Math.max(0.01, uv.getY(k)))) / 2); }); dg.clearGroups();
  const dt = new CanvasTexture(atlas); dt.colorSpace = SRGBColorSpace; const dm = new MeshStandardMaterial({ map: dt, roughness: 0.32 });
  dice[0].geometry.dispose(); dice[0].material.forEach((m) => { m.map.dispose(); m.dispose(); }); dice.forEach((m) => { m.geometry = dg; m.material = dm; });
  const deck = deckY + 0.03; rest.forEach((p) => p.set(p.x * 1.13, deck + D / 2, p.z - 0.13));
  // Falls end at these shares of the throw; speed over the table drops with each one, so the roll follows the travel.
  const HIT = [0.4, 0.68, 0.87, 1], WAY = [0.62, 0.88, 0.97, 1], e = new Matrix4();
  // How high the centre of a turned cube is when it touches the table: it never sinks in and lands on a real edge.
  const support = (q) => { const m = e.makeRotationFromQuaternion(q).elements; return Math.min(1.5, Math.abs(m[1]) + Math.abs(m[5]) + Math.abs(m[9])) * (D / 2); };
  api.roll = async (d, quick) => {
    if (quiet()) return api.showDice(d);
    await Promise.all(dice.map((m, k) => {
      const from = V(k ? -0.6 : -2.2, 2.4, k ? 5.4 : 4.8), end = faceUp(d[k], (k ? 0.45 : -0.3) + rnd(-0.25, 0.25)), dir = rest[k].clone().sub(from).setY(0).normalize(), axis = V(dir.z, 0, -dir.x).applyAxisAngle(UP, k ? 0.35 : -0.3), ms = (quick ? 480 : 950) + k * 120, q = new Quaternion(); let n = 0;
      return anim(ms, (t) => {
        let s = 0; while (s < 3 && t >= HIT[s]) s++;
        const t0 = s ? HIT[s - 1] : 0, w0 = s ? WAY[s - 1] : 0, u = (t - t0) / (HIT[s] - t0), way = w0 + (WAY[s] - w0) * u, dur = HIT[s] - t0;
        m.position.lerpVectors(from, rest[k], way); m.quaternion.setFromAxisAngle(axis, -(1 - way) * Math.PI * 4.5).multiply(end);
        const h = s ? 4 * u * (1 - u) * dur * dur * 9 : 2.4 * (1 - u * u);
        m.position.y = deck + (t === 1 ? D / 2 : support(q.copy(m.quaternion))) + h;
        if (s > n) { n = s; if (s < 3) dust(V(m.position.x, deck, m.position.z), s === 1 ? 7 : 4, '#fff1d6', 1.5 / s, 0.24 / s ** 0.5); }
      });
    }));
  };

  // ---- pieces: they walk and make gestures by themselves (pieces/), here is the light on the space they come to
  let turn = -1; const piece = (id) => tokens[id].userData.piece;
  const move0 = api.move;
  api.move = (who, path, speed) => { const i = path.at(-1); if (!quiet()) pulse(i, colors[who], 0, 900); return Promise.resolve(move0(who, path, speed)).then(() => { if (!quiet() && tokens[who].userData.tile === i) pulse(i, colors[who], 0, 650); }); };
  // whose turn it is: that token stands on a yellow plate
  api.turn = (id) => { if (id === turn) return; turn = id; tokens.forEach((o, k) => piece(k).setTurn(k === id)); dirty(); };

  // ---- owners: a purchase, a whole district, a new house
  const lamps = new Set(), m4 = new Matrix4(), pos = V(0, 0, 0), rot = new Quaternion(), sc = V(1, 1, 1); let had = null;
  const group = (i) => (tiles[i].g === undefined ? [] : tiles.filter((t) => t.g === tiles[i].g).map((t) => t.i));
  const held = (i, S) => group(i).length > 0 && group(i).every((k) => S.owner[k] === S.owner[i]);
  const sync0 = api.sync;
  api.sync = (S) => {
    sync0(S); lamps.clear(); for (const k in S.owner) if (held(+k, S)) lamps.add(+k);
    const up = had && Object.keys(S.houses).filter((k) => S.houses[k] > (had[k] || 0)); had = { ...S.houses };
    if (up?.length && !quiet()) up.forEach((k) => dust(modelAt(+k), 12, '#fff1d6', 1.3, 0.3)); // a new floor
  };
  const flag0 = api.raiseFlag;
  api.raiseFlag = (i, S) => {
    const c = colors[S.owner[i]], set = held(i, S), done = flag0(i, S); api.sync(S); if (quiet()) return done;
    pulse(i, c); paper(modelAt(i), 18, [c, c, '#ffffff'], 0.12);
    if (set) { const lit = x.garland, ids = group(i).filter((k) => k !== i); ids.forEach((k, q) => { pulse(k, c, 220 + q * 160); paper(modelAt(k), 10, [c, '#ffffff'], 0.3 + q * 0.16, 3.8); });
      if (lit) { const all = group(i), home = all.map((k) => { lit.getMatrixAt(k, m4); return V(0, 0, 0).setFromMatrixPosition(m4); }); anim(900, (t) => { all.forEach((k, q) => { const a = Math.max(0.001, back(Math.max(0, Math.min(1, t * 2.2 - q * 0.4)))); lit.setMatrixAt(k, m4.compose(home[q], I4, V(a, a, a))); }); lit.instanceMatrix.needsUpdate = true; }); } }
    return done;
  };
  // Coins fly between the players' chips in the interface, so the table does not repeat them.
  api.pay = async (from) => { if (!fast) { piece(from).play('pay'); dirty(); } };

  // ---- lawn: a light path around the deck and a soft shade under the edge of the ring, laid over the scene's own green. Two triangles
  if (x.lawn) { const side = x.lawn * 2, c = document.createElement('canvas'), n = c.width = c.height = phone ? 512 : 1024, u = n / side, g = c.getContext('2d'), mid = n / 2;
    g.fillStyle = 'rgba(255,240,200,.42)'; g.beginPath(); g.arc(mid, mid + 0.2 * u, 2.62 * u, 0, 7); g.fill();
    for (const [x1, y1] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const d = 0.45 * u, s = g.createLinearGradient(x1 < 0 ? n : 0, y1 < 0 ? n : 0, x1 ? (x1 < 0 ? n - d : d) : 0, y1 ? (y1 < 0 ? n - d : d) : 0); s.addColorStop(0, 'rgba(18,50,59,.3)'); s.addColorStop(1, 'rgba(18,50,59,0)'); g.fillStyle = s; g.fillRect(0, 0, n, n); }
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; const m = new Mesh(new PlaneGeometry(side, side).rotateX(-Math.PI / 2), new MeshLambertMaterial({ map: t, transparent: true, depthWrite: false })); m.position.y = 0.304; m.receiveShadow = true; scene.add(m); }
  x.sun.shadow.radius = phone ? 2 : 4;

  sc.set(1, 1, 1);

  const place = V(0, 0, 0), size = V(1, 1, 1);
  // Runs in the scene's own tick, right before the picture is drawn.
  const frame = () => {
    now = clock();
    pm.uniforms.uNow.value = now; pm.uniforms.uH.value = renderer.domElement.height; cloud.visible = now < busyTill;
    if (!x.ambient()) return;
    for (let i = 0; i < 40; i++) { x.flags.getMatrixAt(i, m4); m4.decompose(place, rot, size); if (size.x > 0.99) { rot.setFromAxisAngle(UP, Math.sin(now * 1.4 + i * 0.8) * 0.16); x.flags.setMatrixAt(i, m4.compose(place, rot, size)); } } x.flags.instanceMatrix.needsUpdate = true;
  };

  const fast0 = api.setFast;
  api.setFast = (on) => { if (on) { for (let q = 0; q < N; q++) attr.aTime.setX(q, -1e4); attr.aTime.needsUpdate = true; busyTill = keepTill = 0; pulses.forEach((m) => { m.visible = false; m.userData.run = null; }); } fast0(on); fast = on; };
  // Where a thing of the table is on the screen, for the interface: the dice.
  api.dicePoint = () => { const p = dice[0].position.clone().add(dice[1].position).multiplyScalar(0.5).project(x.camera), c = renderer.domElement; return { x: ((p.x + 1) / 2) * c.clientWidth, y: ((1 - p.y) / 2) * c.clientHeight }; };
  return { frame, put, keep, deck };
}
