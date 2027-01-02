// The engine the browser tests run in: `BROWSER=webkit` or `BROWSER=firefox` before either command of the tests.
// Without it, and in CI, it is Chromium.
import { type BrowserContext, test as base, type Page } from '@playwright/test';

const ENGINES = ['chromium', 'webkit', 'firefox'] as const;
export const engine = ENGINES.find((name) => name === (process.env.BROWSER || 'chromium')) ?? ENGINES[0];
if (process.env.BROWSER && engine !== process.env.BROWSER) throw new Error(`BROWSER is one of ${ENGINES.join(', ')}`);

// On a Mac, WebKit goes from control to control by Option and Tab; Tab alone stops only where something is typed, as in
// Safari with its settings untouched.
export const TAB = engine === 'webkit' ? 'Alt+Tab' : 'Tab';
// Line boxes are measured by the metrics of a font, which the engines round each in its own way: this many pixels of one
// line in the next are no letter on a letter.
export const AIR = engine === 'chromium' ? 1 : 2.5;
// What an engine calls the whole of an element in the window: WebKit rounds a part of a pixel away.
export const WHOLE = engine === 'chromium' ? 1 : 0.99;
// When a page is open: Firefox ends the load only with the 3D board, which a test may hold back.
export const waitUntil = engine === 'firefox' ? 'commit' : 'load';
// For a test that asks the browser itself, by the protocol of its tools.
export const asksChromium = [engine !== 'chromium', 'only Chromium has this protocol'] as const;

// How the browser is started, for the configs and for `test.use`. `args` are of Chromium alone.
export function launched({ webgl = true, args = [] as string[] } = {}) {
  const graphics = webgl ? '--ignore-gpu-blocklist' : '--disable-3d-apis';
  const options = {
    chromium: { args: [graphics, '--mute-audio', ...args] },
    firefox: { firefoxUserPrefs: { 'webgl.disabled': !webgl, 'media.volume_scale': '0.0' } },
    webkit: {},
  }[engine];
  return { browserName: engine, channel: engine === 'chromium' ? engine : undefined, webgl, launchOptions: options };
}

// The same page without a graphics card: the still board, where the 3D one proves nothing.
export const still = (page: Page | BrowserContext) =>
  page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind === 'webgl2' ? null : (getContext as (...all: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof getContext;
  });

// WebKit has no switch for WebGL: there every page is made without it.
export const test = base.extend<object, { webgl: boolean }>({
  webgl: [true, { option: true, scope: 'worker' }],
  browser: [
    async ({ browser, webgl }, use) => {
      if (engine === 'webkit' && !webgl) {
        const open = browser.newContext.bind(browser);
        browser.newContext = async (options) => {
          const context = await open(options);
          await still(context);
          return context;
        };
      }
      await use(browser);
    },
    { scope: 'worker' },
  ],
});
