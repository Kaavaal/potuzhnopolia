// Pictures of all 40 spaces, 8 in a row, on a clear ground: the models of brands.js as they are, seen a little from the left like on the board.
import { AmbientLight, DirectionalLight, HemisphereLight, Mesh, OrthographicCamera, PCFShadowMap, Scene, SRGBColorSpace, Vector3, WebGLRenderer } from 'three';
import { BRANDS, PLACES, Kit, MODELS, brandMaterial } from '../brands/brands.js';
import { createTroupe } from '../pieces/pieces.js';
import { dress } from '../src/table-scene.js'; // side windows and pipes, the same as on the table
const W = 360, H = 270, SS = 4, TILT = 24 * Math.PI / 180, TURN = 0.42;
window.icons = async (q = 0.92) => {
  await Promise.all(['Oswald', 'Unbounded'].flatMap((f) => ['Аб', 'Ab'].map((t) => document.fonts.load(`700 40px ${f}`, t))));
  const out = document.createElement('canvas'); out.width = W * 8; out.height = H * 5; const x = out.getContext('2d'); x.imageSmoothingQuality = 'high';
  const r = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setSize(W * SS, H * SS); r.outputColorSpace = SRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap;
  const mat = brandMaterial(), half = document.createElement('canvas'), hx = half.getContext('2d'); half.width = W * 2; half.height = H * 2; hx.imageSmoothingQuality = 'high';
  for (const b of [...BRANDS, ...PLACES]) {
    const k = new Kit(); MODELS[b.id](k, {}); dress(k, [b.i].flat()[0], 0); const g = k.merge().rotateY(TURN); g.computeBoundingBox(); const c = g.boundingBox.getCenter(new Vector3()); g.translate(-c.x, 0, -c.z);
    const sc = new Scene(), m = new Mesh(g, mat); m.castShadow = m.receiveShadow = true;
    const s = new DirectionalLight('#fff0d8', 2.45); s.position.set(-2.4, 5, 4.2); s.castShadow = true; s.shadow.mapSize.setScalar(2048); Object.assign(s.shadow.camera, { left: -1.2, right: 1.2, top: 1.2, bottom: -1.2, near: 0.5, far: 14 }); s.shadow.bias = -0.0008; s.shadow.normalBias = 0.006;
    sc.add(m, s, new HemisphereLight('#f2f8ff', '#cfc4b0', 1.3), new AmbientLight('#ffffff', 0.24));
    // the frame is fitted to the drawn outline of the model, so every building is as big as the cell lets it be and stands on one line
    const e = new Vector3(0, Math.sin(TILT), Math.cos(TILT)), up = new Vector3(0, Math.cos(TILT), -Math.sin(TILT)), p = g.attributes.position; let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (let i = 0; i < p.count; i++) { const v = new Vector3().fromBufferAttribute(p, i), y = v.dot(up); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const u = Math.max((x1 - x0) / (W - 20), (y1 - y0) / (H - 18)), cx = (x0 + x1) / 2, bot = y0 - 9 * u, cam = new OrthographicCamera(-W / 2 * u, W / 2 * u, H / 2 * u, -H / 2 * u, 0.1, 20);
    cam.up.copy(up); cam.position.copy(e).multiplyScalar(8).addScaledVector(up, bot + H / 2 * u); cam.position.x = cx; cam.lookAt(cam.position.clone().sub(e)); r.render(sc, cam);
    hx.clearRect(0, 0, W * 2, H * 2); hx.drawImage(r.domElement, 0, 0, W * 2, H * 2); // two steps by half, so that every pixel of the big render counts
    for (const i of [b.i].flat()) x.drawImage(half, (i % 8) * W, Math.floor(i / 8) * H, W, H);
  }
  return out.toDataURL('image/webp', q);
};
// The four pieces of the start screen, on the red stand of the person: [webp of varenyk, melon, mug, corn], on a clear ground.
window.faces = async (q = 0.9) => {
  const W = 300, H = 330, SS = 3, r = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setSize(W * SS, H * SS); r.outputColorSpace = SRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap;
  return ['varenyk', 'melon', 'mug', 'corn'].map((kind) => {
    const sc = new Scene(), t = createTroupe(sc, {}), p = t.add(kind, '#dc321a'); p.yaw = p.yawTo = 0.32; p.finish(); p.update(0);
    const s = new DirectionalLight('#fff0d8', 2.45); s.position.set(-2.4, 5, 4.2); s.castShadow = true; s.shadow.mapSize.setScalar(2048); Object.assign(s.shadow.camera, { left: -1.2, right: 1.2, top: 1.2, bottom: -1.2, near: 0.5, far: 14 }); s.shadow.bias = -0.0008; s.shadow.normalBias = 0.006;
    sc.add(s, new HemisphereLight('#f2f8ff', '#cfc4b0', 1.3), new AmbientLight('#ffffff', 0.24)); sc.updateMatrixWorld(true);
    const a = 0.3, e = new Vector3(0, Math.sin(a), Math.cos(a)), up = new Vector3(0, Math.cos(a), -Math.sin(a)); let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    p.object.traverse((m) => { if (m.isMesh) for (let i = 0; i < m.geometry.attributes.position.count; i++) { const v = m.getVertexPosition(i, new Vector3()).applyMatrix4(m.matrixWorld), y = v.dot(up); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } });
    const u = Math.max((x1 - x0) / (W - 16), (y1 - y0) / (H - 16)), cam = new OrthographicCamera(-W / 2 * u, W / 2 * u, H / 2 * u, -H / 2 * u, 0.1, 20);
    cam.up.copy(up); cam.position.copy(e).multiplyScalar(8).addScaledVector(up, y0 - 8 * u + H / 2 * u); cam.position.x = (x0 + x1) / 2; cam.lookAt(cam.position.clone().sub(e)); r.render(sc, cam);
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = W; c.height = H; x.imageSmoothingQuality = 'high'; x.drawImage(r.domElement, 0, 0, W, H); return c.toDataURL('image/webp', q);
  });
};
