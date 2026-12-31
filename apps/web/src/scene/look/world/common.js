// What every world shares: materials with wind and evening light, the ground, rich water, the sky, small puffs, things that move and things to click.
import { BackSide, BufferAttribute, BufferGeometry, CanvasTexture, Color, DataTexture, FloatType, HalfFloatType, Group, IcosahedronGeometry, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Quaternion, RedFormat, RepeatWrapping, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector2, Vector3, Euler, DataUtils } from 'three';
import { clamp, geometry, mix, noise, random, TAU, V } from './kit.js';

/** Colours and numbers of the day at `t` 0..1 (morning .. evening) from a list of keys. */
export function dayOf(keys) {
  const cache = keys.map((k) => Object.fromEntries(Object.entries(k).map(([n, v]) => [n, typeof v === 'string' ? new Color(v) : v])));
  return (t) => { let i = 0; while (i < keys.length - 2 && t > keys[i + 1].t) i++; const a = cache[i], b = cache[i + 1], k = clamp((t - a.t) / (b.t - a.t)), o = {}; for (const n in a) o[n] = a[n].isColor ? a[n].clone().lerp(b[n], k) : Array.isArray(a[n]) ? a[n].map((v, q) => mix(v, b[n][q], k)) : mix(a[n], b[n], k); return o; };
}

/** Uniforms shared by all materials of one world. */
export const shared = () => ({ uTime: { value: 0 }, uWind: { value: 1 }, uGlow: { value: 0 }, uTint: { value: new Color(1, 1, 1) }, uSun: { value: V(0, 1, 0) }, uSunC: { value: new Color(1, 1, 1) }, uSky: { value: new Color('#bfe0ee') }, uCloud: { value: 0 } });
const CLOUD = `float cloudN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); vec4 h = fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1,0),vec2(127.1,311.7)),dot(i+vec2(0,1),vec2(127.1,311.7)),dot(i+vec2(1,1),vec2(127.1,311.7))))*43758.5453); return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y); }`;
export function worldMaterial(U, opt = {}) {
  const m = new MeshLambertMaterial({ vertexColors: true, ...opt });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aFx; uniform float uTime, uWind; varying float vGlow; varying vec3 vWP;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vGlow = aFx.y; vec4 wp = vec4(position, 1.);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        wp = modelMatrix * wp; vWP = wp.xyz;
        float gust = .55 + .45 * sin(wp.x * .22 + wp.z * .13 - uTime * .7);
        transformed.x += aFx.x * uWind * gust * (sin(uTime * 1.9 + wp.x * 1.3 + wp.z * .9) * .5 + .55);
        transformed.z += aFx.x * uWind * gust * sin(uTime * 1.5 + wp.x * .8 - wp.z * 1.1) * .3;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vGlow; varying vec3 vWP; uniform float uGlow, uTime, uCloud; uniform vec3 uTint;\n${CLOUD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= uTint; float cs = cloudN(vWP.xz * .11 + vec2(uTime * .035, uTime * .012)); diffuseColor.rgb *= 1. - uCloud * smoothstep(.52, .74, cs);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb * vGlow * uGlow;');
  };
  m.customProgramCacheKey = () => 'world' + JSON.stringify(opt); return m;
}

// a grid that is dense in the middle and wide at the horizon
const spread = (i, n, near, far) => { const u = (i / n) * 2 - 1, a = Math.abs(u), k = 0.62; return Math.sign(u) * (a < k ? (a / k) * near : near + (far - near) * ((a - k) / (1 - k)) ** 2.2); };
/** Faceted ground: `h(x, z)` gives the height, `paint(x, y, z, slope)` a colour. */
export function terrain(h, paint, { n = 190, near = 27, far = 130, hole = 0, jit = 0.32 } = {}) {
  const P = [], r = random(91); for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const d = (spread(i + 1, n, near, far) - spread(i, n, near, far)) || 0.4, x = spread(i, n, near, far) + (r() - 0.5) * d * jit * 2, z = spread(j, n, near, far) + (r() - 0.5) * d * jit * 2; P.push(x, h(x, z), z); }
  const pos = new Float32Array(n * n * 18), col = new Float32Array(n * n * 18), nor = new Float32Array(n * n * 18); let o = 0; const a = V(), b = V(), c = V(), m = V(), e = V(), q = new Color();
  const tri = (i, j, k) => { a.fromArray(P, i * 3); b.fromArray(P, j * 3); c.fromArray(P, k * 3); if (hole && [a, b, c].every((v) => Math.abs(v.x) < hole[0] && Math.abs(v.z) < hole[1])) return; m.subVectors(b, a).cross(e.subVectors(c, a)).normalize(); const x = (a.x + b.x + c.x) / 3, y = (a.y + b.y + c.y) / 3, z = (a.z + b.z + c.z) / 3; q.set(paint(x, y, z, m.y)); const f = 0.96 + 0.08 * r(); for (const v of [a, b, c]) { v.toArray(pos, o); m.toArray(nor, o); col[o] = q.r * f; col[o + 1] = q.g * f; col[o + 2] = q.b * f; o += 3; } };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = j * (n + 1) + i; if ((i + j) % 2) { tri(p, p + n + 1, p + 1); tri(p + 1, p + n + 1, p + n + 2); } else { tri(p, p + n + 1, p + n + 2); tri(p, p + n + 2, p + 1); } }
  return geometry({ pos: pos.slice(0, o), nor: nor.slice(0, o), col: col.slice(0, o), fx: new Float32Array((o / 3) * 2) });
}

/** Water that knows how deep it is: colour, foam at the shore, slow waves, sparks of the sun. `depth(x, z)` is positive in water. */
export function water(U, depth, { y = -0.75, near = 30, far = 130, n = 170, size = 48, amp = 0.07, shallow = '#8fd6cf', mid = '#4fa9b8', deep = '#2f7f9e', foam = 1, foamC = '#f4fbf8', res = 768 } = {}) {
  const data = new Uint16Array(res * res); for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) data[j * res + i] = DataUtils.toHalfFloat(clamp(depth(((i + 0.5) / res * 2 - 1) * size, ((j + 0.5) / res * 2 - 1) * size), -2, 4));
  const tex = new DataTexture(data, res, res, RedFormat, HalfFloatType); tex.magFilter = tex.minFilter = LinearFilter; tex.needsUpdate = true;
  const g = new BufferGeometry(), pos = [], idx = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pos.push(spread(i, n, near, far), 0, spread(j, n, near, far)); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = j * (n + 1) + i; idx.push(p, p + n + 1, p + 1, p + 1, p + n + 1, p + n + 2); }
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
  const W = { uDepth: { value: tex }, uSize: { value: size }, uAmp: { value: amp }, uShal: { value: new Color(shallow) }, uMid: { value: new Color(mid) }, uDeep: { value: new Color(deep) }, uFoamC: { value: new Color(foamC) }, uFoam: { value: foam }, uGlint: { value: 1 }, uRain: { value: 0 }, uWT: { value: new Color(1, 1, 1) } };
  const m = new MeshLambertMaterial({ color: '#ffffff' });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, W);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      uniform float uTime, uAmp, uSize; uniform sampler2D uDepth; varying vec3 vW; varying float vD; varying vec3 vWN;
      vec3 wave(vec2 p, vec2 d, float k, float w, float a){ float f = dot(p, d) * k + uTime * w; return vec3(sin(f) * a, cos(f) * a * k * d); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vec2 q = position.xz; float dep = texture2D(uDepth, q / uSize * .5 + .5).r; if (max(abs(q.x), abs(q.y)) > uSize * .98) dep = 3.; vD = dep;
      float a = uAmp * smoothstep(-.1, 1.4, dep);
      vec3 w = wave(q, vec2(.8, .6), .9, 1.1, a) + wave(q, vec2(-.5, .86), 1.7, 1.5, a * .5) + wave(q, vec2(.96, -.28), 2.9, 2.1, a * .26);
      transformed.y += w.x; vW = vec3(q.x, transformed.y, q.y); vWN = normalize(vec3(-w.y, 1., -w.z));`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uTime, uFoam, uGlint, uSize, uRain, uCloud, uAmp; uniform sampler2D uDepth; uniform vec3 uShal, uMid, uDeep, uFoamC, uSun, uSunC, uSky, uWT; varying vec3 vW; varying float vD; varying vec3 vWN; vec3 gWN; float gFoam;
      ${CLOUD}
      vec2 h22(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
      float cells(vec2 p, float t){ vec2 i = floor(p), f = fract(p); float a = 8., b = 8.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), o = h22(i + g); o = .5 + .5 * sin(t + 6.283 * o); float d = length(g + o - f); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return b - a; }`)
      .replace('#include <color_fragment>', `
      vec2 q = vW.xz; float dep = max(abs(q.x), abs(q.y)) > uSize * .97 ? 3. : texture2D(uDepth, q / uSize * .5 + .5).r;
      float n1 = cloudN(q * .55 + uTime * .08), n2 = cloudN(q * 1.6 - uTime * .13), n3 = cloudN(q * 4.3 + vec2(uTime * .3, -uTime * .2));
      float d2 = dep + (n1 - .5) * .22;
      vec3 c = mix(uShal, uMid, smoothstep(.05, .75, d2)); c = mix(c, uDeep, smoothstep(.7, 2.3, d2 + (n1 - .5) * .5));
      float far = smoothstep(26., 60., length(q));
      float net = 1. - smoothstep(.0, .09, cells(q * 1.15 + vec2(n1, n2) * .35, uTime * .55)); c = mix(c, uShal * 1.12, net * .34 * (1. - smoothstep(.3, 1.5, dep)) * (1. - far));
      float net2 = 1. - smoothstep(.0, .05, cells(q * .5 + vec2(n2, n1) * .3 + 9., uTime * .3)); c = mix(c, c * 1.16 + .02, net2 * .5 * smoothstep(.8, 1.6, dep) * (1. - far));
      float w = (n2 - .5) * .16 + (n3 - .5) * .07, run = fract(uTime * .11 + n1 * .25), edge = 1. - smoothstep(.035, .085, dep + w * .8);
      float ring = (1. - smoothstep(.0, .035 + .02 * run, abs(dep + w - mix(.55, .06, run)))) * smoothstep(0., .25, run) * (1. - smoothstep(.75, 1., run) * .4);
      float run2 = fract(uTime * .11 + .5 + n1 * .25), ring2 = (1. - smoothstep(.0, .03, abs(dep + w - mix(.55, .06, run2)))) * smoothstep(0., .25, run2) * step(.34, n3);
      float crest = smoothstep(uAmp * .8, uAmp * 1.3, vW.y - .8 * abs(n3 - .5) * uAmp) * smoothstep(.56, .74, n2) * smoothstep(.5, .66, n3) * smoothstep(.9, 1.5, dep);
      gFoam = clamp(max(max(edge, ring), max(ring2, crest * .75)), 0., 1.) * uFoam * (1. - far * .7);
      vec3 vdir = normalize(cameraPosition - vW); gWN = normalize(vWN + vec3(n2 - .5, 0., n3 - .5) * .34);
      float fr = pow(1. - clamp(dot(vdir, normalize(vWN + (gWN - vWN) * .35)), 0., 1.), 3.); c = mix(c, uSky, clamp(fr * .5, 0., .55));
      c *= uWT; c *= 1. - uCloud * .7 * smoothstep(.52, .74, cloudN(q * .11 + vec2(uTime * .035, uTime * .012)));
      c = mix(c, uFoamC * mix(vec3(1.), uWT, .8), gFoam * .9); diffuseColor.rgb = c;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize((viewMatrix * vec4(gWN, 0.)).xyz);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      vec3 hv = normalize(uSun + normalize(cameraPosition - vW)); vec3 gn = normalize(gWN + vec3(cloudN(vW.xz * 15. + uTime * .9) - .5, 0., cloudN(vW.zx * 15. - uTime * .8) - .5) * .8);
      float sp = pow(max(dot(gn, hv), 0.), 160.); totalEmissiveRadiance += uSunC * smoothstep(.55, .85, sp) * uGlint * .8 * (1. - gFoam);`);
  };
  const mesh = new Mesh(g, m); mesh.position.y = y; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.userData.w = W; mesh.userData.free = () => tex.dispose(); return mesh;
}

/** The dome over everything; the sun or the evening sun stands where the light comes from. */
export function dome(U) {
  const u = { uTop: { value: new Color('#7fb8dc') }, uLow: { value: new Color('#e9f1ec') }, uSunC2: { value: new Color('#fff3d0') }, uStars: { value: 0 } };
  const m = new Mesh(new SphereGeometry(300, 40, 24), new ShaderMaterial({ side: BackSide, depthWrite: false, fog: false, uniforms: { ...u, uSun: U.uSun, uTime: U.uTime }, vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 vP; uniform vec3 uTop, uLow, uSunC2, uSun; uniform float uStars, uTime; ${CLOUD}
    void main(){ vec3 d = normalize(vP); float h = clamp(d.y, 0., 1.); vec3 c = mix(uLow, uTop, pow(smoothstep(0., .42, h), .75)); vec3 s = normalize(vec3(uSun.x, max(.05, uSun.y * .32), -abs(uSun.z))); float a = max(dot(d, s), 0.);
      c = mix(c, uSunC2, pow(a, 18.) * .55 + pow(a, 5.) * .16); c = mix(c, uSunC2 * 1.12, smoothstep(.9986, .999, a));
      vec2 q = d.xz / (d.y + .16); float cl = cloudN(q * 1.1 + uTime * .006) * .6 + cloudN(q * 2.7 + uTime * .01) * .3 + cloudN(q * 6.) * .12; c = mix(c, mix(uLow * 1.05, vec3(1.), .55), smoothstep(.56, .78, cl) * .75 * smoothstep(.0, .12, h));
      vec2 g = floor(d.xz / (d.y + .4) * 90.); float st = fract(sin(dot(g, vec2(12.9, 78.2))) * 43758.5); c += step(.9965, st) * uStars * smoothstep(.1, .4, h);
      gl_FragColor = vec4(c, 1.); }` })); m.renderOrder = -10; m.frustumCulled = false; m.userData.u = u; return m;
}

/** Soft balls and scraps: smoke, splashes, feathers, confetti, fireworks. Lives only while something flies. */
export function puffs(parent, n = 420) {
  const mat = new MeshLambertMaterial({ color: '#ffffff' }), im = new InstancedMesh(new IcosahedronGeometry(1, 1), mat, n), flat = new InstancedMesh(new IcosahedronGeometry(1, 0), new MeshBasicMaterial({ color: '#ffffff' }), n), Z = new Matrix4().makeScale(0, 0, 0), all = [[], []], m = new Matrix4(), q = new Quaternion(), e = new Euler(), c = new Color(), p = V(), s = V();
  [im, flat].forEach((o) => { for (let i = 0; i < n; i++) { o.setMatrixAt(i, Z); o.setColorAt(i, c); } o.frustumCulled = false; o.visible = false; parent.add(o); });
  return {
    /** kind 0 is lit smoke, 1 shines by itself; `flat` makes paper. */
    add(x, y, z, vx, vy, vz, color, { life = 1.4, size = 0.1, g = 0, drag = 1, grow = 0.6, delay = 0, shine = false, paper = false, flat = false, floor = -9 } = {}) { const l = all[shine ? 1 : 0]; if (l.length >= n) l.shift(); l.push({ x, y, z, vx, vy, vz, c: shine ? new Color(color).multiplyScalar(2.1) : new Color(color), life, size, g, drag, grow, t: -delay, paper, flat, floor, r: Math.random() * 6 }); },
    count: () => all[0].length + all[1].length,
    frame(dt) {
      [im, flat].forEach((o, k) => {
        const l = all[k]; if (!l.length) { o.visible = false; return; } o.visible = true;
        for (let i = l.length - 1; i >= 0; i--) { const a = l[i]; a.t += dt; if (a.t > a.life) { l.splice(i, 1); continue; } if (a.t < 0) continue; const f = Math.exp(-a.drag * dt); a.vx *= f; a.vz *= f; a.vy = a.vy * f - a.g * dt; a.x += a.vx * dt; a.y = Math.max(a.floor, a.y + a.vy * dt); a.z += a.vz * dt; }
        for (let i = 0; i < Math.max(l.length, o.userData.was || 0); i++) { const a = l[i]; if (!a || a.t < 0) { o.setMatrixAt(i, Z); continue; } const u = a.t / a.life, r = a.size * (a.paper ? 1 : (0.45 + a.grow * u) * Math.min(1, u * 8)) * (u > 0.65 ? 1 - ((u - 0.65) / 0.35) ** 2 : 1); a.paper ? s.set(r, r * 0.1, r * 0.7) : a.flat ? s.set(r, r * 0.12, r) : s.setScalar(r); o.setMatrixAt(i, m.compose(p.set(a.x, a.y, a.z), q.setFromEuler(e.set(a.paper ? a.t * 7 + a.r : 0, a.r, a.paper ? a.t * 4 : 0)), s)); o.setColorAt(i, a.c); }
        o.userData.was = l.length; o.count = Math.max(1, l.length); o.instanceMatrix.needsUpdate = o.instanceColor.needsUpdate = true;
      });
    },
    dispose() { [im, flat].forEach((o) => { o.geometry.dispose(); o.material.dispose(); o.dispose(); }); },
  };
}

/** A picture drawn in code. */
export function canvasTexture(w, h, draw, { repeat, aniso = 8 } = {}) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = aniso; if (repeat) { t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(...repeat); } return t; }

// ---- cross-stitch, 1 is red, 2 is black, a mirrored half of each pattern
export const STITCH = {
  star: ['0000000100000', '1000001110000', '0100011211000', '0010110201100', '0001120002110', '0011200100211', '0112001110021', '0011200100211', '0001120002110', '0010110201100', '0100011211000', '1000001110000', '0000000100000'],
  leaf: ['0020000200', '0222002220', '0020110200', '0001111000', '0011221100', '0112112110', '0011221100', '0001111000', '0020110200', '0222002220', '0020000200'],
};
export function stitches(g, pat, x, y, s, red = '#b5352c', black = '#2f2a2c') { pat.forEach((row, j) => [...row].forEach((v, i) => { if (v === '0') return; const X = x + i * s, Y = y + j * s; g.strokeStyle = v === '1' ? red : black; g.lineWidth = s * 0.34; g.lineCap = 'round'; g.beginPath(); g.moveTo(X + s * 0.16, Y + s * 0.16); g.lineTo(X + s * 0.84, Y + s * 0.84); g.moveTo(X + s * 0.84, Y + s * 0.16); g.lineTo(X + s * 0.16, Y + s * 0.84); g.stroke(); })); }

/**
 * The part every world has in common: the root, the clock, movers, clicks, rare events and the day.
 * A world adds its things and returns `W.api({...})`.
 */
export function base(name, ctx) {
  const root = new Group(), U = shared(), mat = worldMaterial(U), two = worldMaterial(U, { side: 2 }), movers = [], spots = [], jobs = new Set(), ev = {}, rare = [], garbage = []; let now = 0, nextRare = 14, every = [20, 40], r = random(Math.floor(Math.random() * 1e6) + 3), last = -1, day = null, dayAt = 0.2;
  root.name = 'world:' + name; const smoke = puffs(root, ctx.phone ? 420 : 1500);
  const W = {
    root, U, mat, two, smoke, r, ctx, ev, garbage, dayNow: () => day,
    get now() { return now; },
    mesh(p, m = mat, { cast = true, get = true, parent = root } = {}) { const o = new Mesh(p.isBufferGeometry ? p : geometry(p), m); o.castShadow = cast; o.receiveShadow = get; parent.add(o); return o; },
    /** A group that moves by `f(t, dt, group)`. */
    mover(o, f) { movers.push([f, o]); return o; },
    every(f) { movers.push([f, null]); },
    /** Something to press: where it is, how big and what happens. */
    spot(at, rad, act, hint = '') { spots.push({ at: typeof at === 'function' ? at : () => at, rad, act, hint }); },
    /** A short action of `sec` seconds, `f(k)` with k 0..1. Works by the clock of the world, so it stops with it. */
    run(sec, f, done) { if (ctx.reduced()) { done?.(); return; } jobs.add({ t: 0, sec, f, done }); },
    after(sec, f) { W.run(sec, () => {}, f); },
    rare(f, title) { rare.push([f, title]); },
    burst(x, y, z, n, colors, { v = 2, up = 2, size = 0.09, g = 4, life = 1.3, paper = true, shine = false, drag = 1.2, floor } = {}) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, q = Math.random() * v; smoke.add(x, y, z, Math.cos(a) * q, up * (0.6 + Math.random() * 0.6), Math.sin(a) * q, colors[i % colors.length], { life: life * (0.7 + Math.random() * 0.5), size: size * (0.7 + Math.random() * 0.7), g, paper, shine, drag, floor }); } },
    firework(x, y, z, colors, n = 54, v = 5) {
      for (let q = 0; q < 7; q++) smoke.add(x, y - 2.6 + q * 0.36, z, 0, 0.5, 0, '#ffe2a0', { life: 0.5, size: 0.07, delay: q * 0.05, shine: true, grow: 0.2 });
      for (let k = 0; k < n; k++) { const b = 1 - (2 * k) / n, q = Math.sqrt(1 - b * b), a = k * 2.4, c = k % 6 ? colors[k % colors.length] : '#ffffff'; for (let e = 0; e < 3; e++) smoke.add(x, y, z, Math.cos(a) * q * v, b * v, Math.sin(a) * q * v, c, { life: 1.15 + (k % 5) * 0.09 - e * 0.12, size: 0.17 - e * 0.045, g: 1.5, drag: 2.1, delay: 0.35 + e * 0.07, shine: true, grow: 0.5 }); }
    },
    api(x) {
      const api = {
        name, root, lens: x.lens, intro: x.intro, still: x.still,
        /** Once a frame before the picture is drawn. `dt` in seconds. */
        frame(dt, calm) {
          now += dt; U.uTime.value = now; for (const [f, o] of movers) f(now, dt, o);
          for (const j of [...jobs]) { j.t += dt; const k = Math.min(1, j.t / j.sec); j.f(k); if (k === 1) { jobs.delete(j); j.done?.(); } }
          smoke.frame(dt); if (!calm && rare.length && now > nextRare) { nextRare = now + r(...every); api.rare(); }
        },
        rare(i) { if (i === undefined) { do i = Math.floor(r() * rare.length); while (rare.length > 1 && i === last); } last = i; rare[i][0](); return rare[i][1]; },
        rareEvery(gap) { every = gap; nextRare = now + r(...gap) * 0.7; },
        rares: rare.map((q) => q[1]),
        /** 0 is morning, 1 is evening. */
        day(t) { dayAt = t; day = x.days(t); const d = day; U.uGlow.value = d.glow; U.uTint.value.copy(d.tint); U.uSun.value.set(...d.sun).normalize(); U.uSunC.value.copy(d.sunC); U.uSky.value.copy(d.sky); U.uCloud.value = d.cloud ?? 0.16; x.onDay?.(d, t); return d; },
        get dayAt() { return dayAt; },
        /** 'buy' | 'floor' | 'tow' | 'last' | 'win' | 'start', data: { x, z, color }. */
        event(kind, data = {}) { ev[kind]?.({ x: 0, z: 0, color: '#ffce2e', ...data }); },
        /** What a press would hit, or null; click plays it and returns its name. */
        pick(ray) { let best = null, bd = 1e9; for (const s of spots) { const p = s.at(), o = ray.origin, d = ray.direction, k = (p.x - o.x) * d.x + (p.y - o.y) * d.y + (p.z - o.z) * d.z, q = Math.hypot(o.x + d.x * k - p.x, o.y + d.y * k - p.y, o.z + d.z * k - p.z); if (q < s.rad && q / s.rad < bd) { bd = q / s.rad; best = s; } } return best; },
        click(ray) { const best = api.pick(ray); best?.act(); return best ? best.hint || true : null; },
        spots: () => spots.map((s) => ({ hint: s.hint, ...(({ x: a, y, z }) => ({ x: a, y, z }))(s.at()) })),
        dispose() { root.traverse((o) => { o.geometry?.dispose(); o.userData.free?.(); for (const m of [o.material ?? []].flat()) { m.map?.dispose(); m.dispose(); } if (o.isInstancedMesh) o.dispose(); }); garbage.forEach((q) => q.dispose()); mat.dispose(); two.dispose(); root.removeFromParent(); },
      };
      return api;
    },
  };
  return W;
}
export { Vector2, Vector3 };
