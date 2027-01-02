// What the person chose for this browser (design-spec.md section 3), behind localStorage. Whoever needs a value reads it
// here. The silence of the bots is kept by listen/talk.ts, the name and the piece by the start screen.
const KEY = 'settings';

const yesNo = (value: unknown) => typeof value === 'boolean';
const whole = (least: number, most: number) => (value: unknown) =>
  Number.isInteger(value) && (value as number) >= least && (value as number) <= most;

type Camera = 'all' | 'follow' | 'far';
const oneOf = (values: readonly string[]) => (value: unknown) => values.includes(value as string);

const DEFAULTS = {
  // «Усе поле», «За фішкою», «Здалеку»; nothing chosen yet: the device says.
  camera: null as Camera | null,
  // «За грою», «День», «Вечір».
  light: 'game' as 'game' | 'day' | 'evening',
  // «Події світу»: «Часто», «Рідко», «Вимкнено».
  rare: 'often' as 'often' | 'seldom' | 'off',
  // «Спокійно», «Звичайно», «Швидко», «Миттєво».
  speed: 1,
  // «Чекати на мене».
  wait: false,
  sound: true,
  // The two volumes, in per cent.
  fx: 50,
  city: 50,
};
export type Values = typeof DEFAULTS;

const FITS: Record<keyof Values, (value: unknown) => boolean> = {
  camera: oneOf(['all', 'follow', 'far']),
  light: oneOf(['game', 'day', 'evening']),
  rare: oneOf(['often', 'seldom', 'off']),
  speed: whole(0, 3),
  wait: yesNo,
  sound: yesNo,
  fx: whole(0, 100),
  city: whole(0, 100),
};

// What is unknown or broken gives way to the default, each value for itself.
function remembered(): Values {
  let saved: Record<string, unknown>;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '') ?? {};
  } catch {
    saved = {};
  }
  const kept = Object.entries(FITS).flatMap(([key, fits]) => (fits(saved[key]) ? [[key, saved[key]]] : []));
  return { ...DEFAULTS, ...Object.fromEntries(kept) };
}

export class Settings {
  #now = $state(remembered());

  get now(): Readonly<Values> {
    return this.#now;
  }

  set(change: Partial<Values>) {
    Object.assign(this.#now, change);
    try {
      localStorage.setItem(KEY, JSON.stringify(this.#now));
    } catch {
      // Without storage the choice lasts as long as the page.
    }
  }
}

// One for the page, so that without storage the next game has them too.
export const settings = new Settings();
