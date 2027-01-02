// The one entry of the new pieces. What they are told by the game: table-scene.js.
//   const troupe = createTroupe(scene, { reduced: () => false, phone: false });
//   const piece = troupe.add('varenyk', '#dc321a');            // piece.object goes to its space like the old token
//   piece.move(points, { pace, onMark }), piece.play('buy' | 'pay' | 'win', { loop }), piece.setTurn(true), troupe.tow(piece, road)
//   troupe.update(dt) in every frame; it says true while something still moves
import { Vector3 } from 'three';
import { Piece, material, near0 as near, smooth } from './rig.js';
import { TREATS } from './treats.js';
import { TOW, BED } from './tow.js';
import { createPuffs } from './puffs.js';
export { boardRoute, towRoute, paceOf } from './route.js';
export function createTroupe(parent, { reduced = () => false, phone = false } = {}) {
  const puffs = createPuffs(parent, { max: phone ? 50 : 90 }), pieces = [], jobs = new Set(); let truck = null, trip = null;
  const job = (time, f) => new Promise((done) => jobs.add({ t: 0, time, f, done }));
  const ride = (p) => { const s = truck.object.scale.x, y = truck.yaw, o = truck.object.position; p.object.position.set(o.x + Math.sin(y) * BED.back * s, o.y + BED.up * s, o.z + Math.cos(y) * BED.back * s); p.yaw = p.yawTo = y; };
  const api = {
    pieces, puffs,
    add(kind, color) { const p = new Piece(kind, TREATS[kind], color, { reduced, phone, puffs }); pieces.push(p); parent.add(p.object); return p; },
    remove(p) { pieces.splice(pieces.indexOf(p), 1); p.dispose(); },
    get asked() { return !!trip || jobs.size > 0 || pieces.some((p) => p.run || p.act || p.carried); },
    get busy() { return !!trip || jobs.size > 0 || pieces.some((p) => p.busy); },
    update(dt) {
      dt = Math.min(dt, 0.1); for (const j of [...jobs]) { j.t += dt; const k = Math.min(1, j.t / j.time); j.f(k); if (k === 1) { jobs.delete(j); j.done(); } }
      if (truck?.object.visible) { truck.update(dt); if (trip?.on) ride(trip.piece); } for (const p of pieces) p.update(dt); const some = puffs.update(dt); return some || api.busy;
    },
    /** The tow truck comes, takes the piece and brings it along `road` (points on the ground, the last is where it will stand). */
    async tow(piece, road, { pace = 2.2, yaw = null } = {}) {
      api.cancelTow(); piece.finish(); const end = road.at(-1), ground = piece.object.position.y, floor = piece.floor; const place = () => { piece.carried = null; piece.object.position.set(end.x, end.y || ground, end.z); piece.yawTo = piece.resting(yaw ?? Math.atan2(end.x - road.at(-2).x, end.z - road.at(-2).z)); };
      if (reduced()) { place(); piece.yaw = piece.yawTo; piece.update(0); return; }
      if (!truck) { truck = new Piece('tow', TOW, '#ffb81f', { reduced, phone, puffs }); parent.add(truck.object); } const my = trip = { piece, on: false, place }, S = (piece.object.scale.x / piece.size) * 0.95, live = () => trip === my, T = truck.object, size = (a, b) => (k) => T.scale.setScalar(Math.max(0.001, S * (a + (b - a) * smooth(k)))); truck.floor = floor;
      const dir = road[1].clone().sub(road[0]).setY(0).normalize(), right = new Vector3(-dir.z, 0, dir.x).multiplyScalar(0.44 * S / 0.8), A = road[0].clone().add(right); T.visible = true; truck.place(A.clone().addScaledVector(dir, -1.5).setY(ground), Math.atan2(dir.x, dir.z)); truck.stand = 0; job(0.2, size(0, 1));
      await truck.move([T.position.clone(), A.clone().addScaledVector(dir, -BED.back * S)], { keep: true }); if (!live()) return;
      // up on the bed in one arc
      piece.carried = truck; const from = piece.object.position.clone(), yaw0 = piece.yaw, to = new Vector3(), arc = (a, b, k, h) => { const e = smooth(k); piece.object.position.lerpVectors(a, b, e); piece.object.position.y += Math.sin(Math.PI * k) * h; };
      await job(0.46, (k) => { if (!live()) return; ride(piece); to.copy(piece.object.position); arc(from, to, k, 0.34); piece.yaw = piece.yawTo = yaw0 + near(truck.yaw - yaw0) * smooth(k); }); if (!live()) return; my.on = true; truck.vsq -= 3; piece.vsq -= 4; await job(0.12, () => {}); if (!live()) return;
      const last = road.at(-1).clone().sub(road.at(-2)).setY(0), len = last.length(); last.normalize(); const stop = road.at(-1).clone().addScaledVector(last, -Math.min(0.55, len * 0.6)); await truck.move([T.position.clone(), ...road.slice(1, -1), stop], { keep: true, pace }); if (!live()) return;
      my.on = false; const off = piece.object.position.clone(), goal = end.clone().setY(end.y || ground), y1 = piece.yaw; piece.yawTo = piece.resting(yaw ?? Math.atan2(last.x, last.z)); const y2 = piece.yawTo; await job(0.42, (k) => { if (!live()) return; arc(off, goal, k, 0.3); piece.yaw = piece.yawTo = y1 + near(y2 - y1) * smooth(k); }); if (!live()) return; place(); piece.yawTo = y2; piece.vsq -= 5; puffs.put('puff', goal, { n: 9, size: 0.045, v: 1, ring: true, life: 0.42, floor });
      // the truck backs off, turns away and is gone
      const back = new Vector3(Math.sin(truck.yaw), 0, Math.cos(truck.yaw)); const leave = job(0.55, (k) => { if (!live()) return; T.position.addScaledVector(back, -0.012); truck.dist -= 0.012; if (k > 0.45) size(1, 0)((k - 0.45) / 0.55); }); my.leaving = true; leave.then(() => { if (live()) { T.visible = false; trip = null; } });
    },
    cancelTow() { if (!trip) return; const t = trip; trip = null; if (!t.leaving) t.place(); if (truck) { truck.finish(); truck.object.visible = false; } for (const j of [...jobs]) { jobs.delete(j); j.done(); } },
    /** Everything to its end at once, for a skipped animation. */
    finish() { api.cancelTow(); pieces.forEach((p) => p.finish()); puffs.clear(); },
    dispose() { api.cancelTow(); pieces.forEach((p) => p.dispose()); truck?.dispose(); puffs.dispose(); material.dispose(); }, // the material is shared by all troupes: without this it holds every renderer it was drawn by
  };
  return api;
}
