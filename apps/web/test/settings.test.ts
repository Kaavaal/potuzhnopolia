// What the person chose, kept in the browser: a broken value or no storage never breaks the page.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Settings } from '../src/game/settings.svelte.js';

const DEFAULTS = { camera: null, light: 'game', rare: 'often', speed: 1, wait: false, sound: true, fx: 50, city: 50 };
const storage = new Map<string, string>();

beforeEach(() => {
  storage.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('the settings', () => {
  it('begin with the defaults of the spec and are there after a reload', () => {
    const first = new Settings();
    expect(first.now).toEqual(DEFAULTS);
    first.set({ speed: 3, wait: true });
    first.set({ sound: false, fx: 0 });
    first.set({ camera: 'far', light: 'evening', rare: 'off' });
    expect(new Settings().now).toEqual({
      camera: 'far',
      light: 'evening',
      rare: 'off',
      speed: 3,
      wait: true,
      sound: false,
      fx: 0,
      city: 50,
    });
  });

  it.each(['', 'not json', 'null', '7', '"text"', '[]'])('take %j in the storage for nothing', (text) => {
    storage.set('settings', text);
    expect(new Settings().now).toEqual(DEFAULTS);
  });

  it('give the default for each broken value and keep the others', () => {
    const broken = { speed: 4, wait: 'yes', sound: false, fx: 101, city: 12.5, other: 1 };
    storage.set('settings', JSON.stringify(broken));
    expect(new Settings().now).toEqual({ ...DEFAULTS, sound: false });
    storage.set(
      'settings',
      JSON.stringify({ camera: 'near', light: 1, rare: null, speed: '2', wait: null, sound: 0, fx: -1, city: 100 }),
    );
    expect(new Settings().now).toEqual({ ...DEFAULTS, city: 100 });
  });

  it('last as long as the page when the storage throws', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    for (const none of [undefined, { getItem: blocked, setItem: blocked }]) {
      vi.stubGlobal('localStorage', none);
      const settings = new Settings();
      settings.set({ speed: 2 });
      expect(settings.now).toEqual({ ...DEFAULTS, speed: 2 });
    }
  });
});
