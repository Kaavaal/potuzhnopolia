// The sound in the page: it starts with the first real press, is silent on a hidden page, lets the audio sleep and
// wakes it, and keeps the town sounding around the board (design-spec.md section 20). The numbers are the look's.
// Make one while a game is open and stop() it when the game is left.
import type { SoundName, SoundOptions } from './kit.js';
import { createSound } from './sound.js';

export interface SoundSettings {
  on: boolean;
  // The two volumes, 0 to 100.
  fx: number;
  city: number;
}

export function pageSound(random: () => number = Math.random) {
  const sound = createSound({ context: () => new AudioContext({ latencyHint: 'interactive' }), random });
  const settings: SoundSettings = { on: true, fx: 50, city: 50 };
  // 0 is morning, 1 is evening; the zoom of the camera, null without one.
  const around = { dusk: 0.35, zoom: null as number | null };
  let touched = false;
  let broken = false;
  let sleepTimer: ReturnType<typeof setTimeout> | undefined;
  let townTimer: ReturnType<typeof setTimeout> | undefined;

  const hush = () => !settings.on || document.hidden;
  const near = () => (around.zoom === null ? 0.6 : Math.max(0.3, Math.min(1, 0.32 + 0.3 * around.zoom)));
  const clear = () => {
    clearTimeout(sleepTimer);
    clearTimeout(townTimer);
  };

  // Without Web Audio, or with one that throws, the game goes on: one line in the console and silence from then on.
  function safely(act: () => void) {
    if (broken) return;
    try {
      act();
    } catch (error) {
      broken = true;
      clear();
      console.warn(`the game is without sound: ${error}`);
      try {
        sound.close();
      } catch {
        // already said
      }
    }
  }

  const playCity = (name: SoundName, v: number) => {
    if (sound.count('city') < 8) sound.playCity(name, { v });
  };

  // Birds and the sea by day, crickets in the evening. The nearer the camera, the louder.
  function town() {
    clearTimeout(townTimer);
    if (settings.city) {
      sound.air(0.35 + 0.65 * near());
      const cricket = random() < (around.dusk - 0.45) * 2.4;
      playCity(cricket ? 'cricket' : 'bird', near() * (0.5 + random() * 0.5));
    } else sound.air(0);
    townTimer = setTimeout(() => safely(town), 1300 + random() * 3400);
  }

  function wake() {
    if (!touched) return;
    safely(() => {
      clear();
      if (hush()) {
        sound.mute();
        sleepTimer = setTimeout(() => safely(sound.suspend), 160);
        return;
      }
      if (!sound.resume()) throw new Error('Web Audio does not start');
      town();
    });
  }

  const press = (event: Event) => {
    if (!event.isTrusted) return;
    const first = !touched;
    touched = true;
    if (first || (!sound.running && !hush())) wake();
  };
  // A touch counts for the browser only when it is lifted.
  const lift = () => {
    if (touched && !hush() && !sound.running) wake();
  };
  const leave = () => {
    clear();
    touched = false;
    safely(sound.close);
  };

  const offs = (
    [
      [window, 'pointerdown', press],
      [window, 'keydown', press],
      [window, 'pointerup', lift],
      [window, 'pagehide', leave],
      [document, 'visibilitychange', wake],
    ] as const
  ).map(([target, type, listener]) => {
    target.addEventListener(type, listener, true);
    return () => target.removeEventListener(type, listener, true);
  });

  return {
    play<N extends SoundName>(name: N, options?: SoundOptions[N] & { v?: number }) {
      safely(() => sound.play(name, options));
    },
    // A sound of the town that has its moment: the bells of the last round.
    pass(name: SoundName, v = 1) {
      safely(() => playCity(name, v * near()));
    },
    // How many effects are sounding.
    busy: () => sound.count('fx'),
    set(change: Partial<SoundSettings>) {
      Object.assign(settings, change);
      safely(() => {
        sound.setVolume('fx', settings.fx);
        sound.setVolume('city', settings.city);
      });
      wake();
    },
    around(change: Partial<typeof around>) {
      Object.assign(around, change);
    },
    stop() {
      for (const off of offs) off();
      leave();
    },
  };
}

export type PageSound = ReturnType<typeof pageSound>;
