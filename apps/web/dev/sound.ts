// Development page, not a page of the game: the page's sound alone, for e2e/sound.spec.ts.
import { pageSound } from '../src/sound/page.js';

export const dev = { pageSound, sound: null as ReturnType<typeof pageSound> | null };

Object.assign(window, { dev });
document.body.dataset.ready = '';
