// Sound made in code with Web Audio: no files, no libraries. soundKit draws the sounds into any audio context, the
// page's or an offline one of a check; soundDesk is the way out for them. No clock and no randomness of their own.
/** @typedef {import('@game/rules').Piece} Piece */
/** @typedef {Record<never, never>} None */
/**
 * What each sound takes: `ms` of a throw of the dice, the piece and the number of its step, `n` coins, the coins that
 * change hands in a trade.
 * @typedef {{
 *   dice: { ms?: number }, step: { kind?: Piece, n?: number }, coinsIn: { n?: number }, coinsOut: { n?: number },
 *   agreed: { coins?: number }, buy: None, rentIn: None, rentOut: None, district: None, tow: None, good: None,
 *   bad: None, proposal: None, refused: None, turn: None, open: None, close: None, tap: None, win: None,
 *   winBot: None, clap: None, boom: None, bird: None, cricket: None, train: None, plane: None, rain: None,
 *   splash: None, bell: None,
 * }} SoundOptions
 */
/** @typedef {keyof SoundOptions} SoundName */

/**
 * @param {BaseAudioContext} ac
 * @param {AudioNode} out
 * @param {() => number} random
 */
export const soundKit = (ac, out, random) => {
  const noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate),
    data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;
  const vary = (x, k = 0.03) => x * (1 + (random() * 2 - 1) * k),
    rnd = (a, b) => a + random() * (b - a),
    st = (n) => 2 ** (n / 12);
  // what is sounding now: one function a sound or a loop, that takes it out of the graph
  const sounding = new Set(),
    loops = new Set();
  // One sound is one gain; when its last source has ended it leaves the graph, so nothing is left behind.
  const voice = (v) => {
    const g = ac.createGain();
    let n = 0;
    g.gain.value = v;
    g.connect(out);
    const parts = [];
    const drop = () => {
      for (const [src, e] of parts) {
        src.onended = null;
        src.stop();
        e.disconnect();
      }
      g.disconnect();
      sounding.delete(drop);
    };
    sounding.add(drop);
    const add = (src, node, t, a, d, peak) => {
      const e = ac.createGain();
      node.connect(e);
      e.connect(g);
      n++;
      parts.push([src, e]);
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(peak, t + a);
      e.gain.exponentialRampToValueAtTime(peak * 0.002, t + a + d);
      e.gain.linearRampToValueAtTime(0, t + a + d + 0.012);
      src.stop(t + a + d + 0.02);
      src.onended = () => {
        e.disconnect();
        if (!--n) {
          g.disconnect();
          sounding.delete(drop);
        }
      };
    };
    return {
      // a tone: f in hertz, `to` is where it slides
      tone(t, f, d, g0, { type = 'sine', a = 0.003, to, lp } = {}) {
        const o = ac.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(f, t);
        if (to) o.frequency.exponentialRampToValueAtTime(to, t + a + d);
        let q = o;
        if (lp) {
          q = ac.createBiquadFilter();
          q.type = 'lowpass';
          q.frequency.value = lp;
          o.connect(q);
        }
        o.start(t);
        add(o, q, t, a, d, g0);
      },
      // filtered noise: breath, cloth, sea, clicks
      hiss(t, d, g0, { type = 'bandpass', f = 1000, q = 1, a = 0.002, to } = {}) {
        const s = ac.createBufferSource(),
          k = ac.createBiquadFilter();
        s.buffer = noise;
        s.loop = true;
        k.type = type;
        k.Q.value = q;
        k.frequency.setValueAtTime(f, t);
        if (to) k.frequency.exponentialRampToValueAtTime(to, t + a + d);
        s.connect(k);
        s.start(t, rnd(0, 1.5));
        add(s, k, t, a, d, g0);
      },
    };
  };
  // the two materials of the whole set: a piece of wood that is knocked and a wooden bar that sings
  const wood = (w, t, f, g, d = 0.07) => {
    w.tone(t, f, d, g, { a: 0.001 });
    w.tone(t, f * 2.76, d * 0.45, g * 0.35, { a: 0.001 });
    w.hiss(t, 0.018, g * 0.8, { f: Math.min(3200, f * 3.4), q: 0.9 });
  };
  const bar = (w, t, f, g, d = 0.5) => {
    w.tone(t, f, d, g, { a: 0.002 });
    w.tone(t, f * 3.93, d * 0.22, g * 0.16, { a: 0.001 });
    w.hiss(t, 0.012, g * 0.25, { f: 1500 });
  };
  const coin = (w, t, g, p = 1) => {
    const f = vary(1080 * p, 0.05);
    w.tone(t, f, 0.17, g, { a: 0.001 });
    w.tone(t, f * 1.51, 0.11, g * 0.5, { a: 0.001 });
    w.tone(t, f * 2.42, 0.05, g * 0.18, { a: 0.001 });
  };
  const tune = (w, t, notes, gap, g, d, root = 523.25) => {
    notes.forEach((n, i) => {
      bar(w, t + i * gap + rnd(0, 0.006), root * st(n), g, d);
    });
  };
  const boom = (w, t, g) => {
    w.tone(t, vary(120, 0.15), 0.5, g, { to: 42, a: 0.004 });
    w.hiss(t, 0.45, g * 0.55, { type: 'lowpass', f: 900, to: 160 });
    for (let i = 0; i < 9; i++) w.hiss(t + 0.16 + rnd(0, 0.55), 0.02, g * rnd(0.05, 0.2), { f: rnd(1400, 2600), q: 2 });
  };
  const S = {
    // the throw takes `ms`; the falls stand at the same shares of it as in the look's table-fx.js
    dice(w, t, { ms = 950 }) {
      for (let i = 0; i < 4; i++) wood(w, t + i * 0.045 + rnd(0, 0.015), vary(620, 0.18), 0.1, 0.03);
      for (let k = 0; k < 2; k++)
        [0.4, 0.68, 0.87, 1].forEach((h, i) => {
          wood(
            w,
            t + (h * (ms + k * 120)) / 1000,
            vary([300, 390, 450, 480][i] * (k ? 1.13 : 1), 0.06),
            [0.38, 0.24, 0.13, 0.08][i],
            [0.1, 0.07, 0.05, 0.04][i],
          );
        });
    },
    // dough, a hollow ball, a cup on a saucer, a dry cob
    step(w, t, { kind = 'varenyk', n = 0 }) {
      const u = n % 2 ? 1.09 : 1;
      if (kind === 'melon') {
        w.tone(t, vary(235 * u), 0.11, 0.34, { to: 165 });
        w.hiss(t, 0.03, 0.14, { f: 620 });
      } else if (kind === 'mug') {
        w.tone(t, vary(1240 * u), 0.07, 0.085, { a: 0.001 });
        w.tone(t, vary(2050 * u), 0.035, 0.03, { a: 0.001 });
        wood(w, t, vary(330 * u), 0.2, 0.05);
      } else if (kind === 'corn') {
        wood(w, t, vary(520 * u), 0.2, 0.035);
        wood(w, t + 0.034, vary(690 * u), 0.12, 0.03);
      } else {
        w.tone(t, vary(165 * u), 0.1, 0.38, { to: 92 });
        w.hiss(t, 0.05, 0.17, { type: 'lowpass', f: 560 });
      }
    },
    buy(w, t) {
      w.tone(t, 150, 0.14, 0.42, { to: 78 });
      wood(w, t, 260, 0.24, 0.09);
      tune(w, t + 0.09, [0, 4, 7], 0.085, 0.2, 0.42);
      coin(w, t + 0.36, 0.07);
    },
    coinsIn(w, t, { n = 5 }) {
      for (let i = 0; i < n; i++) coin(w, t + i * 0.062 + rnd(0, 0.014), 0.18, 0.86 + i * 0.055);
    },
    coinsOut(w, t, { n = 5 }) {
      for (let i = 0; i < n; i++) coin(w, t + i * 0.066 + rnd(0, 0.014), 0.15, 1.02 - i * 0.07);
      w.hiss(t, 0.16, 0.07, { type: 'lowpass', f: 800, a: 0.02 });
    },
    rentIn(w, t) {
      S.coinsIn(w, t, { n: 6 });
      tune(w, t + 0.24, [4, 9], 0.11, 0.18, 0.4);
    },
    rentOut(w, t) {
      S.coinsOut(w, t, { n: 6 });
      tune(w, t + 0.2, [-3, -8], 0.15, 0.19, 0.38);
    },
    district(w, t) {
      tune(w, t, [0, 4, 7, 12, 16], 0.095, 0.19, 0.6);
      tune(w, t + 0.52, [12, 7, 4], 0.004, 0.115, 0.9);
      for (let i = 0; i < 5; i++) coin(w, t + 0.6 + i * 0.07, 0.035, 1 + i * 0.08);
    },
    tow(w, t) {
      for (let i = 0; i < 4; i++)
        w.tone(t + 0.1 + i * 0.27, i % 2 ? 311 : 392, 0.24, 0.115, { type: 'triangle', a: 0.03, lp: 1100 });
      for (let i = 0; i < 15; i++)
        w.tone(t + i * 0.1, vary(66, 0.06), 0.1, 0.17, { type: 'triangle', a: 0.02, lp: 260 });
      w.hiss(t, 1.5, 0.05, { type: 'lowpass', f: 300, a: 0.15 });
      wood(w, t + 1.48, 170, 0.26, 0.12);
    },
    good(w, t) {
      tune(w, t, [7, 12, 16], 0.09, 0.2, 0.5);
    },
    bad(w, t) {
      w.tone(t, 247, 0.22, 0.26, { type: 'triangle', to: 208, a: 0.02, lp: 900 });
      w.tone(t + 0.24, 196, 0.4, 0.28, { type: 'triangle', to: 139, a: 0.02, lp: 760 });
    },
    // a trade: a sheet slides over the table and two notes ask; a handshake; two dull knocks
    proposal(w, t) {
      w.hiss(t, 0.2, 0.09, { f: 700, to: 1500, q: 0.7, a: 0.05 });
      wood(w, t + 0.2, vary(300), 0.16, 0.06);
      tune(w, t + 0.3, [2, 7], 0.15, 0.19, 0.45);
    },
    agreed(w, t, { coins = 0 }) {
      w.tone(t, 175, 0.13, 0.36, { to: 90 });
      wood(w, t, 310, 0.22, 0.07);
      w.tone(t + 0.15, 190, 0.11, 0.3, { to: 100 });
      wood(w, t + 0.15, 350, 0.18, 0.06);
      tune(w, t + 0.3, [0, 7, 12], 0.09, 0.19, 0.5);
      if (coins) S[coins > 0 ? 'coinsIn' : 'coinsOut'](w, t + 0.62, { n: 6 });
    },
    refused(w, t) {
      wood(w, t, vary(230), 0.3, 0.1);
      wood(w, t + 0.17, vary(185), 0.3, 0.13);
      w.tone(t + 0.17, 150, 0.2, 0.16, { to: 110, a: 0.01 });
    },
    turn(w, t) {
      tune(w, t, [-5, 0], 0.13, 0.22, 0.55);
    },
    open(w, t) {
      w.hiss(t, 0.09, 0.06, { f: 480, to: 950, q: 0.8, a: 0.02 });
      wood(w, t + 0.03, vary(430), 0.075, 0.04);
    },
    close(w, t) {
      w.hiss(t, 0.08, 0.05, { f: 900, to: 420, q: 0.8, a: 0.015 });
      wood(w, t + 0.02, vary(330), 0.07, 0.04);
    },
    tap(w, t) {
      wood(w, t, vary(560, 0.05), 0.075, 0.03);
    },
    // the person has won: a fanfare on the bars with a drum under it; a bot has won: the same tune, calmer
    win(w, t) {
      [0, 0.18, 0.36, 0.54, 0.9, 1.08].forEach((d, i) => {
        const c = [
          [0, 4, 7],
          [0, 4, 7],
          [0, 4, 7],
          [5, 9, 12],
          [2, 7, 11],
          [4, 7, 12, 16],
        ][i];
        c.forEach((n) => {
          bar(w, t + d + rnd(0, 0.008), 392 * st(n), 0.135, i > 2 ? 0.9 : 0.35);
        });
        w.tone(t + d, 130, 0.16, 0.2, { to: 70 });
      });
      tune(w, t + 1.35, [12, 16, 19, 24], 0.08, 0.1, 0.8, 392);
    },
    winBot(w, t) {
      [
        [0, 4],
        [5, 9],
        [2, 7],
        [0, 4, 7],
      ].forEach((c, i) => {
        c.forEach((n) => {
          bar(w, t + i * 0.24, 349.23 * st(n), 0.15, i === 3 ? 1.1 : 0.45);
        });
      });
    },
    clap(w, t) {
      for (let i = 0; i < 46; i++) {
        const u = rnd(0, 2.3);
        w.hiss(t + u, 0.028, 0.5 * Math.min(1, u * 4 + 0.3) * (1 - u / 2.6), { f: rnd(750, 1500), q: 1.3 });
      }
    },
    boom(w, t) {
      w.tone(t, 380, 0.32, 0.035, { to: 900, a: 0.08 });
      boom(w, t + 0.36, 0.34);
    },
    // ---- the city around
    bird(w, t) {
      const f = rnd(1500, 2150),
        n = 2 + Math.floor(rnd(0, 4));
      for (let i = 0; i < n; i++)
        w.tone(t + i * rnd(0.11, 0.17), vary(f, 0.09), 0.075, 0.09, {
          to: vary(f * (i % 2 ? 0.82 : 1.22), 0.05),
          a: 0.018,
        });
    },
    cricket(w, t) {
      const f = rnd(2150, 2500);
      for (let k = 0; k < 2 + Math.floor(rnd(0, 2)); k++)
        for (let i = 0; i < 4; i++) w.tone(t + k * 0.3 + i * 0.034, f, 0.018, 0.05, { a: 0.007 });
    },
    train(w, t) {
      for (const [d, l] of [
        [0, 0.32],
        [0.46, 0.85],
      ])
        for (const f of [349, 440, 523]) w.tone(t + d, f, l, 0.06, { type: 'triangle', a: 0.06, lp: 1200 });
      for (let i = 0; i < 14; i++)
        w.hiss(t + 0.5 + i * (0.2 - i * 0.005), 0.08, 0.11 * (1 - i / 16), { type: 'lowpass', f: 560, a: 0.015 });
    },
    plane(w, t) {
      for (const f of [82, 123.5]) w.tone(t, f, 3.4, 0.12, { type: 'triangle', to: f * 0.8, a: 1.6, lp: 320 });
      w.hiss(t, 3.2, 0.09, { type: 'lowpass', f: 420, to: 180, a: 1.6 });
    },
    rain(w, t) {
      w.hiss(t, 4.5, 0.11, { f: 1300, q: 0.4, a: 1.8 });
      for (let i = 0; i < 26; i++) w.tone(t + rnd(0.5, 5), rnd(900, 1700), 0.03, 0.022, { to: 700 });
    },
    splash(w, t) {
      for (let i = 0; i < 3; i++) {
        w.hiss(t + i * 0.45, 0.28, 0.22, { f: 900, to: 380, q: 0.7, a: 0.015 });
        w.tone(t + i * 0.45 + 0.05, 420, 0.09, 0.05, { to: 760 });
      }
    },
    bell(w, t) {
      for (const [m, g] of [
        [1, 0.17],
        [2.02, 0.08],
        [2.98, 0.045],
      ])
        w.tone(t, 294 * m, 1.7 / m, g, { a: 0.003 });
    },
  };
  return {
    names: /** @type {SoundName[]} */ (Object.keys(S)),
    // how many sounds are in the graph, loops apart
    get live() {
      return sounding.size;
    },
    /**
     * `v` is how loud, 1 is the sound as it was made.
     * @template {SoundName} N
     * @param {N} name
     * @param {SoundOptions[N] & { v?: number }} [o]
     * @param {number} [t]
     */
    play(name, o = /** @type {SoundOptions[N] & { v?: number }} */ ({}), t = ac.currentTime + 0.005) {
      S[name](voice(o.v ?? 1), t, o);
    },
    // The sea and the far hum of the town: two loops that breathe. set(0..1) changes how loud, stop() takes them away.
    air() {
      const g = ac.createGain(),
        all = [g];
      g.gain.value = 0;
      g.connect(out);
      for (const [f, q, v, r, deep] of [
        [420, 0.5, 0.17, 0.09, 0.08],
        [190, 0.7, 0.14, 0.043, 0.03],
      ]) {
        const s = ac.createBufferSource(),
          k = ac.createBiquadFilter(),
          e = ac.createGain(),
          l = ac.createOscillator(),
          m = ac.createGain();
        s.buffer = noise;
        s.loop = true;
        k.type = 'lowpass';
        k.frequency.value = f;
        k.Q.value = q;
        e.gain.value = v;
        l.frequency.value = r;
        m.gain.value = deep;
        l.connect(m);
        m.connect(e.gain);
        s.connect(k);
        k.connect(e);
        e.connect(g);
        s.start(0, r * 9);
        l.start();
        all.push(s, k, e, l, m);
      }
      const stop = () => {
        for (const n of all) {
          n.stop?.();
          n.disconnect();
        }
        loops.delete(stop);
      };
      loops.add(stop);
      return { set: (/** @type {number} */ v) => g.gain.setTargetAtTime(v, ac.currentTime, 0.6), stop };
    },
    // everything that sounds or waits for its time leaves the graph
    stop() {
      for (const drop of [...sounding, ...loops]) drop();
    },
  };
};
// The way out for everything: two volumes, the main one, and a soft roof at -4 dB, so that many sounds at once never clip.
/**
 * @param {BaseAudioContext} ac
 * @param {AudioNode} [to]
 */
export const soundDesk = (ac, to = ac.destination) => {
  const [fx, city, main] = [0, 1, 2].map(() => ac.createGain()),
    roof = ac.createWaveShaper(),
    c = new Float32Array(2049);
  for (let i = 0; i < c.length; i++) c[i] = 0.7 * Math.tanh((i / 1024 - 1) / 0.7);
  roof.curve = c;
  fx.connect(main);
  city.connect(main);
  main.connect(roof);
  roof.connect(to);
  const close = () => {
    for (const node of [fx, city, main, roof]) node.disconnect();
  };
  return { fx, city, main, close };
};
