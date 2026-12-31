// The last touch over any scene: soft contact shadows, a little glow, distance blur away from the board, a calmer frame. The board itself is never blurred or dimmed.
import { DepthTexture, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, FloatType, Vector2, Vector3, Vector4, WebGLRenderTarget, RGBAFormat, UnsignedByteType } from 'three';
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
export function post(renderer, { board, phone }) {
  const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new Mesh(new PlaneGeometry(2, 2)), sc = new Scene(); quad.frustumCulled = false; sc.add(quad);
  const rt = (o = {}) => new WebGLRenderTarget(4, 4, { minFilter: LinearFilter, magFilter: LinearFilter, type: HalfFloatType, depthBuffer: false, ...o });
  const main = rt({ depthBuffer: true, samples: phone ? 2 : 4 }), ao = rt({ type: UnsignedByteType }), ao2 = rt({ type: UnsignedByteType }), b = [rt(), rt(), rt(), rt(), rt()]; main.depthTexture = new DepthTexture(4, 4, FloatType); main.depthTexture.minFilter = main.depthTexture.magFilter = NearestFilter;
  const mat = (u, f) => new ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: u, vertexShader: VS, fragmentShader: f });
  const P = { tD: { value: main.depthTexture }, uInv: { value: new Matrix4() }, uPro: { value: new Matrix4() }, uPx: { value: new Vector2() }, uWorld: { value: new Matrix4() } };
  const POS = `uniform sampler2D tD; uniform mat4 uInv, uPro; uniform vec2 uPx; vec3 pos(vec2 u){ u = (floor(u / uPx + .25) + .5) * uPx; float d = texture2D(tD, u).r; vec4 p = uInv * vec4(vec3(u, d) * 2. - 1., 1.); return p.xyz / p.w; }`;
  const mAO = mat({ ...P, uR: { value: 0.5 } }, `varying vec2 vUv; uniform float uR; ${POS}
    void main(){ vec3 p = pos(vUv); if (texture2D(tD, vUv).r > .9999) { gl_FragColor = vec4(1.); return; }
      vec3 a = pos(vUv + vec2(uPx.x, 0.)) - p, a2 = p - pos(vUv - vec2(uPx.x, 0.)), c = pos(vUv + vec2(0., uPx.y)) - p, c2 = p - pos(vUv - vec2(0., uPx.y)); if (abs(a2.z) < abs(a.z)) a = a2; if (abs(c2.z) < abs(c.z)) c = c2; vec3 n = normalize(cross(a, c));
      float r0 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.283, o = 0.; float px = uR * uPro[1][1] / -p.z * .5; 
      for (int i = 0; i < ${phone ? 7 : 12}; i++) { float k = (float(i) + .5) / ${phone ? '7.' : '12.'}, t = r0 + float(i) * 2.399; vec2 d = vec2(cos(t), sin(t)) * k * px; d.x *= uPx.x / uPx.y; vec3 v = pos(vUv + d) - p; float l2 = dot(v, v); o += max(dot(v, n) - .012, 0.) / (l2 + .02) * smoothstep(uR * uR * 1.6, uR * uR * .3, l2); }
      gl_FragColor = vec4(vec3(clamp(1. - o * ${phone ? '.30' : '.175'}, 0., 1.)), 1.); }`);
  const mAB = mat({ ...P, t: { value: null }, uDir: { value: new Vector2() } }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 uDir; ${POS}
    void main(){ float z = pos(vUv).z, s = 0., w = 0.; for (int i = -3; i <= 3; i++) { vec2 u = vUv + uDir * float(i); float q = exp(-abs(pos(u).z - z) * 5.) * (1. - abs(float(i)) * .18); s += texture2D(t, u).r * q; w += q; } gl_FragColor = vec4(vec3(s / w), 1.); }`);
  const mDown = mat({ t: { value: null }, uPx: { value: new Vector2() }, uCut: { value: 0 } }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 uPx; uniform float uCut; void main(){ vec3 c = vec3(0.); for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) c += min(texture2D(t, vUv + (vec2(x, y) - .5) * uPx * 2.).rgb, vec3(4.)); c *= .25; if (uCut > 0.) c *= smoothstep(uCut, uCut + .7, max(c.r, max(c.g, c.b))); gl_FragColor = vec4(c, 1.); }`);
  const mBlur = mat({ t: { value: null }, uDir: { value: new Vector2() } }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 uDir; void main(){ vec3 c = texture2D(t, vUv).rgb * .227; c += (texture2D(t, vUv + uDir * 1.385).rgb + texture2D(t, vUv - uDir * 1.385).rgb) * .316; c += (texture2D(t, vUv + uDir * 3.23).rgb + texture2D(t, vUv - uDir * 3.23).rgb) * .0705; gl_FragColor = vec4(c, 1.); }`);
  const look = { uAO: { value: 1 }, uBloom: { value: 0.5 }, uDof: { value: 0.7 }, uCalm: { value: 0.07 }, uVig: { value: 0.22 }, uLift: { value: new Vector3(1, 1, 1) } };
  const mEnd = mat({ ...P, ...look, t: { value: main.texture }, tA: { value: ao.texture }, tS: { value: b[1].texture }, tB: { value: b[2].texture }, tB2: { value: b[4].texture }, uB: { value: new Vector4(...board) } }, `varying vec2 vUv; uniform sampler2D t, tA, tS, tB, tB2; uniform mat4 uWorld; uniform float uAO, uBloom, uDof, uCalm, uVig; uniform vec4 uB; uniform vec3 uLift; ${POS}
    void main(){ vec3 c = texture2D(t, vUv).rgb; float raw = texture2D(tD, vUv).r; vec3 w = (uWorld * vec4(pos(vUv), 1.)).xyz; vec2 q = abs(w.xz) - uB.xy; float d = length(max(q, 0.)); float on = (1. - smoothstep(0., .5, d)) * step(uB.z, w.y); if (raw > .9999) { d = 60.; on = 0.; }
      vec3 s = texture2D(tS, vUv).rgb; float off = 1. - on; c = mix(c, s, smoothstep(5., 26., d) * uDof * off); c *= mix(1., texture2D(tA, vUv).r, uAO * mix(.72, .7, on));
      c += (texture2D(tB, vUv).rgb * .5 + texture2D(tB2, vUv).rgb * .8) * uBloom * mix(1., .25, on);
      float l = dot(c, vec3(.2126, .7152, .0722)); float k = uCalm * off * smoothstep(0., 1.5, d); c = max(mix(vec3(l), c, 1. + .13 * off - k * .55), 0.); c = mix(c, vec3(.52, .53, .5), k * .5); c *= mix(uLift, vec3(1.), off);
      vec2 v = vUv - .5; c *= 1. - uVig * off * smoothstep(.32, .95, length(v) * 1.35);
      gl_FragColor = vec4(c, 1.);
      #include <colorspace_fragment>
    }`);
  const draw = (m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(sc, cam); };
  let W = 0, H = 0; const size = new Vector2();
  return {
    look, on: true,
    render(scene, camera) {
      if (!this.on) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      renderer.getDrawingBufferSize(size); if (size.x !== W || size.y !== H) { W = size.x; H = size.y; main.setSize(W, H); const h = (n) => [Math.max(1, W >> n), Math.max(1, H >> n)]; ao.setSize(...h(1)); ao2.setSize(...h(1)); b[0].setSize(...h(1)); b[1].setSize(...h(2)); b[2].setSize(...h(2)); b[3].setSize(...h(4)); b[4].setSize(...h(4)); }
      renderer.setRenderTarget(main); renderer.render(scene, camera); const info = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; const auto = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false;
      P.uInv.value.copy(camera.projectionMatrixInverse); P.uPro.value.copy(camera.projectionMatrix); P.uWorld.value.copy(camera.matrixWorld); P.uPx.value.set(1 / W, 1 / H);
      if (look.uAO.value > 0) { draw(mAO, ao); mAB.uniforms.t.value = ao.texture; mAB.uniforms.uDir.value.set(2 / W, 0); draw(mAB, ao2); mAB.uniforms.t.value = ao2.texture; mAB.uniforms.uDir.value.set(0, 2 / H); draw(mAB, ao); }
      const down = (from, to, w, h, cut = 0) => { mDown.uniforms.t.value = from.texture; mDown.uniforms.uPx.value.set(1 / w, 1 / h); mDown.uniforms.uCut.value = cut; draw(mDown, to); }, blur = (a, tmp, w, h, n = 1) => { for (let i = 0; i < n; i++) { mBlur.uniforms.t.value = a.texture; mBlur.uniforms.uDir.value.set(1 / w, 0); draw(mBlur, tmp); mBlur.uniforms.t.value = tmp.texture; mBlur.uniforms.uDir.value.set(0, 1 / h); draw(mBlur, a); } };
      const w4 = W >> 2, h4 = H >> 2, w16 = W >> 4, h16 = H >> 4; down(main, b[0], W, H); down(b[0], b[1], W >> 1, H >> 1); blur(b[1], b[2], w4, h4); down(b[1], b[2], w4, h4, 1.02); down(b[2], b[3], w4, h4); blur(b[3], b[4], w16, h16, 2); mBlur.uniforms.t.value = b[3].texture; mBlur.uniforms.uDir.value.set(1 / w16, 0); draw(mBlur, b[4]);
      draw(mEnd, null); renderer.shadowMap.enabled = auto; this.info = info;
    },
    dispose() { [main, ao, ao2, ...b].forEach((r) => r.dispose()); [mAO, mAB, mDown, mBlur, mEnd].forEach((m) => m.dispose()); quad.geometry.dispose(); main.depthTexture.dispose(); },
  };
}
