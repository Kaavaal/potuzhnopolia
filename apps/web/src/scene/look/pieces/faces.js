// Faces of the pieces: three mouths, mood and blinking.
import { show, PI } from './rig.js';

/** Three mouths in one place: only one is shown. */
export const mouths = (rig, parent, at, s = 1, c = '#8e3b2e') => {
  rig.bone('smile', parent, at, (k) => k.arc(0.03 * s, 0.0052 * s, c, 0, 0.022 * s, 0, PI * 1.18, PI * 1.82, 7, 4));
  rig.bone('laugh', parent, at, (k) => { k.e([[-0.034, 0.012], [-0.025, -0.012], [0, -0.024], [0.025, -0.012], [0.034, 0.012]].map(([a, b]) => [a * s, b * s]), 0.008 * s, '#7c2f2a').b(0.05 * s, 0.008 * s, 0.01 * s, '#ffffff', 0, 0.004 * s, 0.001); }, { s: 0 });
  rig.bone('sad', parent, at, (k) => k.arc(0.024 * s, 0.0052 * s, c, 0, -0.024 * s, 0, PI * 0.18, PI * 0.82, 7, 4), { s: 0 });
};
export const mood = (B, s) => { const joy = Math.max(s.w.buy, s.w.win), low = Math.max(s.w.pay, s.carry); show(B.laugh, joy > 0.4 ? 1 : 0); show(B.sad, joy <= 0.4 && low > 0.35 ? 1 : 0); show(B.smile, joy <= 0.4 && low <= 0.35 ? 1 : 0); };
/** Blinks every few seconds; the eyes close for joy. */
export const blink = (p, B, s) => { const t = (s.t + p.seed) % 3.7, shut = s.idle && (t < 0.13 || (t > 0.3 && t < 0.4 && p.seed > 5)) ? 0.12 : 1; B.eyes.scale.y = Math.min(shut, 1 - 0.45 * s.w.pay); };
