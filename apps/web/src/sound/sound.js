// The sound of one page: two volumes, effects and the city, over the kit and the desk. When to sound is the caller's.
import { soundDesk, soundKit } from './kit.js';

/** @typedef {import('./kit.js').SoundName} SoundName */
/** @typedef {import('./kit.js').SoundOptions} SoundOptions */
/** @typedef {'fx' | 'city'} Bus */

/**
 * Nothing exists and nothing sounds until resume() is called, which has to happen in a press: the browser refuses sound
 * before one. Without audio every call does nothing.
 * @param {{ context: () => AudioContext, random: () => number }} page `context` makes `new AudioContext()`
 */
export function createSound({ context, random }) {
  let audio = null,
    loop = null,
    level = 0,
    on = false;
  const volume = { fx: 50, city: 50 };
  const loud = (/** @type {Bus} */ bus) => (volume[bus] / 100) ** 1.6 * 2.1;
  function mix() {
    if (!audio) return;
    const { ac, desk } = audio;
    desk.fx.gain.setTargetAtTime(loud('fx'), ac.currentTime, 0.03);
    desk.city.gain.setTargetAtTime(loud('city') * 0.8, ac.currentTime, 0.1);
  }
  function fade(to, seconds) {
    if (!audio) return;
    const { ac, desk } = audio;
    desk.main.gain.cancelScheduledValues(ac.currentTime);
    desk.main.gain.setTargetAtTime(to, ac.currentTime, seconds);
  }
  function drift() {
    if (level > 0 && on && volume.city) {
      loop ??= audio?.city.air() ?? null;
      loop?.set(level);
    } else {
      loop?.stop();
      loop = null;
    }
  }
  function open() {
    let ac;
    try {
      ac = context();
      const desk = soundDesk(ac);
      desk.main.gain.value = 0;
      audio = { ac, desk, fx: soundKit(ac, desk.fx, random), city: soundKit(ac, desk.city, random) };
      mix();
    } catch {
      audio = null;
      ac?.close?.().catch(() => {});
    }
  }
  /**
   * @param {Bus} bus
   * @returns {<N extends SoundName>(name: N, options?: SoundOptions[N] & { v?: number }) => void}
   */
  const player = (bus) => (name, options) => {
    if (on && volume[bus] && audio?.ac.state === 'running') audio[bus].play(name, options);
  };

  return {
    // false: there is no audio to start.
    resume() {
      if (!audio) open();
      if (!audio) return false;
      on = true;
      audio.ac.resume().catch(() => {});
      fade(1, 0.05);
      drift();
      return true;
    },
    get running() {
      return audio?.ac.state === 'running';
    },
    // how many sounds of one bus are in the graph
    /** @param {Bus} bus */
    count: (bus) => audio?.[bus].live ?? 0,
    // For sound switched off or a hidden page: mute() fades out, suspend() a moment later lets the audio sleep.
    mute() {
      on = false;
      fade(0, 0.02);
    },
    suspend() {
      audio?.ac.suspend().catch(() => {});
    },
    /** @param {Bus} bus @param {number} value 0 to 100 */
    setVolume(bus, value) {
      volume[bus] = value;
      mix();
      drift();
    },
    play: player('fx'),
    playCity: player('city'),
    // The sea and the hum of the town, 0 to 1: the nearer the camera, the louder. 0 takes the loops away.
    /** @param {number} value */
    air(value) {
      level = value;
      drift();
    },
    get live() {
      return audio ? audio.fx.live + audio.city.live : 0;
    },
    close() {
      on = false;
      loop = null;
      if (!audio) return;
      const { ac, desk, fx, city } = audio;
      audio = null;
      fx.stop();
      city.stop();
      desk.close();
      ac.close().catch(() => {});
    },
  };
}
