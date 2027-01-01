// The party on the central square after the last round: a podium for three, the fourth claps beside it, evening, fireworks in the colours
// of the players, and a camera that rises over the board and then comes down to them. Joined by a few lines in table-scene.js.
import { AdditiveBlending, BoxGeometry, CanvasTexture, Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, ShaderMaterial, SRGBColorSpace, Vector2, Vector3 } from 'three';
const V = (x, y, z) => new Vector3(x, y, z), mix = (a, b, k) => a + (b - a) * k, smooth = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
// the black player and the dark blue one get light sparks: they are seen in the evening sky
const SPARKS = ['#ff5b3a', '#5f93ff', '#ff62c6', '#ffe9b0'];
const GOLD = '#ffc64a', RISE = 0.36; // a rocket flies as long as its whistle in table-sound.js
const still = (m, order) => { m.frustumCulled = false; m.renderOrder = order; m.raycast = () => {}; return m; };
// Sparks: thin rays with a bright dot in front and a tail that fades. One draw call; the flight is computed on the GPU from its start.
function sparkler(max) {
  const g = new InstancedBufferGeometry(), at = {}, t0 = performance.now(), clock = () => (performance.now() - t0) / 1000, c = new Color(); let head = 0;
  g.setAttribute('position', new PlaneGeometry(2, 2).attributes.position); g.setIndex([0, 2, 1, 2, 3, 1]); g.instanceCount = max;
  for (const [k, n] of [['aAt', 3], ['aVel', 3], ['aCol', 3], ['aTime', 4], ['aFall', 2]]) g.setAttribute(k, at[k] = new InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(DynamicDrawUsage));
  const m = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uNow: { value: 0 }, uSize: { value: new Vector2(1, 1) }, uPx: { value: 1 } },
    vertexShader: `attribute vec3 aAt, aVel, aCol; attribute vec4 aTime; attribute vec2 aFall; uniform float uNow, uPx; uniform vec2 uSize; varying vec3 vCol; varying vec4 vP;
      vec4 go(float t){ vec3 p = aAt + aVel * (1. - exp(-aFall.y * t)) / aFall.y; p.y -= aFall.x * t * t * .5; return projectionMatrix * viewMatrix * vec4(p, 1.); }
      void main(){ float t = uNow - aTime.x, k = t / max(aTime.y, .001); if (k < 0. || k > 1. || aTime.y == 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        vec4 a = go(t), b = go(max(0., t - aTime.w)); vec2 A = a.xy / a.w * uSize * .5, B = b.xy / b.w * uSize * .5, d = A - B; float l = length(d), r = aTime.z * uPx; d = l > .01 ? d / l : vec2(0., 1.);
        float R = r * 2.6, x = position.x > 0. ? l + R : -R; vec2 q = B + d * x + vec2(-d.y, d.x) * position.y * R; vP = vec4(x, position.y * R, l, r);
        float out_ = 1. - smoothstep(.55, 1., k); vCol = aCol * out_ * (k > .6 ? .75 + .25 * sin(uNow * 40. + aAt.x * 9. + aVel.x * 50.) : 1.); gl_Position = vec4(q / (uSize * .5) * a.w, a.z, a.w); }`,
    fragmentShader: `varying vec3 vCol; varying vec4 vP;
      void main(){ float h = clamp(vP.x / max(vP.z, 1.), 0., 1.), w = vP.w * (.16 + .34 * h), ray = step(0., vP.x) * step(vP.x, vP.z) * (1. - smoothstep(w, w + 1., abs(vP.y))) * h * h * .85, dot_ = length(vP.xy - vec2(vP.z, 0.));
        float core = 1. - smoothstep(vP.w * .75, vP.w + .6, dot_), glow = .3 * pow(max(0., 1. - dot_ / (vP.w * 2.6)), 2.); gl_FragColor = vec4(mix(vCol, vec3(max(vCol.r, max(vCol.g, vCol.b))), core * .5) * (max(ray, core) + glow), 1.);
        #include <colorspace_fragment>
      }` });
  const mesh = still(new Mesh(g, m), 12); mesh.onBeforeRender = (r) => { m.uniforms.uNow.value = clock(); r.getDrawingBufferSize(m.uniforms.uSize.value); m.uniforms.uPx.value = m.uniforms.uSize.value.y / 900 * (m.uniforms.uSize.value.x < m.uniforms.uSize.value.y ? 0.85 : 1); };
  return { mesh, stuff: [g, m], put(p, v, color, { delay = 0, life, size, tail, g: fall, drag }) { const q = head++ % max; c.set(color); at.aAt.setXYZ(q, p.x, p.y, p.z); at.aVel.setXYZ(q, v.x, v.y, v.z); at.aCol.setXYZ(q, c.r, c.g, c.b); at.aTime.setXYZW(q, clock() + delay, life, size, tail); at.aFall.setXY(q, fall, drag); for (const k in at) at[k].needsUpdate = true; } };
}
// The night around: the whole picture goes dark but for a soft pool of light over the podium. It is laid over the picture, so no light is added.
function night(since) {
  const g = new PlaneGeometry(2, 2), m = new ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { uAt: { value: new Vector3() }, uK: { value: 0 }, uWide: { value: 1 } }, vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'varying vec2 vP; uniform vec3 uAt; uniform float uK, uWide; void main(){ vec2 d = (vP - uAt.xy) * vec2(uWide, 1.15); gl_FragColor = vec4(.012, .016, .06, uK * mix(.06, .72, smoothstep(.7, 1.5, length(d) / uAt.z))); }' });
  const mesh = still(new Mesh(g, m), 10), a = new Vector3(), b = new Vector3(); mesh.onBeforeRender = (r, s, cam) => { a.set(0, 1.35, 0).project(cam); b.set(0, 1.35, 0).applyMatrix4(cam.matrixWorldInverse); b.x += 2.7; b.applyMatrix4(cam.projectionMatrix); m.uniforms.uWide.value = cam.projectionMatrix.elements[5] / cam.projectionMatrix.elements[0]; m.uniforms.uAt.value.set(a.x, a.y, Math.max(0.05, Math.abs(b.x - a.x) * m.uniforms.uWide.value)); m.uniforms.uK.value = smooth((performance.now() - since()) / 2600); };
  return { mesh, stuff: [g, m] };
}
export function addParty(api, { scene, tokens, anim, dirty, reduced, phone, TOP, deck, begin, settle, dice, colors, camera, screen }) {
  let now = null; const slow = () => reduced();
  const digit = (n) => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.font = '800 104px unbounded, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#14262d'; x.fillText(n, 64, 70); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t; };
  const W = 1.18, D = 1.16, HIGH = [1.02, 0.68, 0.42], AT = [0, -W, W];
  // `order`: the ids from the first to the last, `rank`: their places, the same for a tie
  function build(order, rank) {
    const g = new Group(), stuff = [], put = (geo, m, x, y, z) => { const o = new Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); stuff.push(geo, m); return o; };
    const seats = order.slice(0, 3).map((id, k) => { const h = HIGH[rank[k] - 1], x = AT[k]; put(new BoxGeometry(W - 0.02, h, D), new MeshLambertMaterial({ color: '#fbf3e0' }), x, h / 2, 0); put(new BoxGeometry(W + 0.03, 0.09, D + 0.05), new MeshLambertMaterial({ color: colors[id] }), x, h - 0.03, 0); const t = digit(rank[k]), s = Math.min(0.5, h * 0.72); const q = put(new PlaneGeometry(s, s), new MeshBasicMaterial({ map: t, transparent: true }), x, (h - 0.08) / 2, D / 2 + 0.012); q.castShadow = false; stuff.push(t); return V(x, deck + h + 0.02, 0.02); });
    g.position.y = deck; scene.add(g); return { g, stuff, spots: [...seats, V(W * 1.72, deck, 0.95)] };
  }
  // a place for a burst: in the upper part of the picture that the window leaves free, above the far side of the board
  const sky = () => { const [w, h] = screen(), { left, right, top, bottom } = now.pad, x = left + (w - left - right) * (0.12 + Math.random() * 0.76), y = top + (h - top - bottom) * (0.05 + Math.random() * 0.2), d = V((x / w) * 2 - 1, 1 - (y / h) * 2, 0.5).unproject(camera).sub(camera.position); const p = camera.position.clone().addScaledVector(d, (-3.5 - Math.random() * 1.5 - camera.position.z) / d.z); p.y = Math.max(1.8, p.y); return p; };
  // how far the camera stands from the podium; a phone on its side fits it into the part that the window leaves free
  const near = (radius, high) => { const [w, h] = screen(), { left, right, top, bottom } = now.pad; return phone && w > h ? Math.max(high(4.6, top + bottom), high(6.4 * h / (w - left - right), 0)) : Math.max(radius(phone ? 6.1 : 6.6), high(4.6, top + bottom)); };
  api.party = {
    get on() { return !!now; },
    // where the camera wants to be; `goal()` of the scene asks this while the party goes on
    shot(wide, radius, high) {
      const t = slow() ? 99 : (performance.now() - now.t0) / 1000, far = { ty: 0.4, r: wide.r * 1.16, polar: 0.66, az: 0 }, k = smooth((t - 1.1) / 2.7), sway = slow() ? 0.16 : 0.2 * Math.sin((t - 1.1) * 0.32);
      return { tx: 0, tz: 0, ox: (now.pad.right - now.pad.left) / 2, oy: (now.pad.bottom - now.pad.top) / 2, ty: mix(far.ty, 1.72, k), r: mix(far.r, near(radius, high), k), polar: mix(far.polar, 1.2, k), az: k * sway };
    },
    get pad() { return now.pad; }, set pad(p) { if (now) { now.pad = { left: 0, right: 0, top: 0, bottom: 0, ...p }; begin(3); } },
    // everybody comes to the square; the promise is kept when the winner stands. `cue(name)` tells the page what to play
    async start(order, rank, cue = () => {}) {
      api.party.stop(); const { g, stuff, spots } = build(order, rank), me = now = { t0: performance.now(), pad: { left: 0, right: 0, top: 0, bottom: 0 }, g, stuff, timers: [], order, sparks: sparkler(phone ? 420 : 1100) }, live = () => now === me, piece = (id) => tokens[id].userData.piece;
      { const dark = night(() => (slow() ? -1e6 : me.t0)); scene.add(dark.mesh, me.sparks.mesh); stuff.push(...dark.stuff, ...me.sparks.stuff); me.dark = dark.mesh; }
      dice.forEach((m) => { m.visible = false; }); api.highlight(null); begin(2.2); api.day(1, slow() ? 0 : 2600);
      const size = (k) => piece(order[k]).size * (k ? 1.2 : 1.42), put = (k) => { const id = order[k], o = tokens[id], q = piece(id); o.visible = true; o.position.copy(spots[k]); o.scale.setScalar(size(k)); q.floor = spots[k].y; q.yaw = q.yawTo = q.resting(0); };
      order.forEach((id) => piece(id).finish());
      me.end = () => { order.forEach((id, k) => { piece(id).finish(); put(k); }); g.scale.y = 1; if (!slow()) piece(order[0]).play('win', { loop: true }); dirty(); };
      if (slow()) { me.end(); return; }
      g.scale.y = 0.01; anim(700, (t) => { if (live()) g.scale.y = 0.01 + 0.99 * smooth(t); });
      const after = (ms, f) => me.timers.push(setTimeout(() => { if (live() && !me.over) f(); }, ms)), jump = (k) => { const id = order[k], o = tokens[id], a = o.position.clone(), s = o.scale.x, b = spots[k]; o.visible = true; piece(id).yawTo = piece(id).resting(0); return anim(760, (t) => { if (!live() || me.over) return; const e = smooth(t); o.position.lerpVectors(a, b, e); o.position.y += Math.sin(Math.PI * t) * 2.2; o.scale.setScalar(mix(s, size(k), e)); if (t === 1) { put(k); piece(id).vsq -= 5; cue('land', k); if (k) piece(id).play('buy'); } }); };
      [3, 2, 1].forEach((k, i) => after(900 + i * 430, () => jump(k)));
      // the others clap: their glad gesture again and again, never all at once
      [1, 2, 3].forEach((k) => { const again = () => { piece(order[k]).play('buy'); after(2500 + Math.random() * 1700, again); }; after(4200 + k * 520, again); });
      await new Promise((ok) => { me.release = ok; after(2300, async () => { await jump(0); if (!live() || me.over) return ok(); piece(order[0]).play('win', { loop: true }); cue('win'); api.party.fire(cue); setTimeout(ok, 2500); }); });
    },
    // fireworks over the far side of the board: often for ten seconds, then now and then for a minute
    fire(cue = () => {}) {
      const me = now; if (!me || slow()) return; let n = 0; api.town.event('end', colors[me.order[0]]);
      const one = () => { if (now !== me) return; if (!document.hidden) {
        const gold = n % 4 === 3, c = gold ? GOLD : n % 2 ? SPARKS[me.order[(n >> 1) % 4]] : SPARKS[me.order[0]], m = phone ? 46 : 96, big = 0.85 + Math.random() * 0.35, p = sky();
        me.sparks.put(V(p.x - 0.4, p.y - 2.6, p.z), V(0.4 / RISE, 2.6 / RISE, 0), GOLD, { life: RISE, size: 2, tail: 0.13, drag: 0.01, g: 0 }); // the rocket goes up, then it opens
        for (let k = 0; k < m; k++) { const y = 1 - (2 * k + 1) / m, r = Math.sqrt(1 - y * y), f = k * 2.4 + n, v = V(Math.cos(f) * r, y, Math.sin(f) * r).multiplyScalar((gold ? 7 : 8.4) * (phone ? 0.72 : 1) * big * (0.82 + Math.random() * 0.22)); me.sparks.put(p, v, k % 9 === 4 ? '#ffffff' : k % 7 === 2 ? GOLD : c, { delay: RISE, life: (gold ? 1.9 : 1.6) + Math.random() * 0.5, size: gold ? 1.9 : 2.3, tail: gold ? 0.6 : 0.34, g: gold ? 1.9 : 1, drag: 2.5 }); }
        anim((RISE + 2.5) * 1000, () => {}, false); cue('boom');
      } n++; if (n < 60) me.timers.push(setTimeout(one, n < 16 ? 430 + Math.random() * 330 : 1500 + Math.random() * 1500)); };
      one();
    },
    // the person did not want to wait
    skip() { const me = now; if (!me || me.over) return; me.over = true; me.t0 = -1e6; me.end(); api.day(1); begin(0); me.release?.(); },
    // back to the game board, as it was left
    stop() { const me = now; if (!me) return; now = null; me.release?.(); me.timers.forEach(clearTimeout); me.g.removeFromParent(); me.dark.removeFromParent(); me.sparks.mesh.removeFromParent(); me.stuff.forEach((x) => x.dispose()); dice.forEach((m) => { m.visible = true; }); tokens.forEach((o) => { const q = o.userData.piece; q.finish(); q.floor = TOP; o.visible = o.userData.tile >= 0; }); settle(); begin(0); },
    // for checks: the three on the podium and the fourth, on the screen
    boxes: () => api.pieces(1),
  };
}
