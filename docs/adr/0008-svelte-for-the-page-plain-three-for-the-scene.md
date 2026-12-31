# 0008. Svelte 5 for the page, a plain Three.js scene

- **Status:** Accepted
- **Date:** 2026-12-31

## Context

The page around the board is written again ([ADR-0006](0006-the-look-moves-in-as-modules-the-page-is-rewritten.md)): about fifteen
windows and blocks over one state. The mock-up is HTML and CSS. The scene is written, 125 to 129 draw calls with ten shaders of
its own, and it is approved.

One screen (a table of 4 rows, a list of 28 places) in four versions: Svelte 5.64 is 13.7 KB of script after compression and 3.8
µs an event, React 19.3 57.9 KB and 6.5 µs, Solid 2.0 13.6 KB and 2.5 µs, no framework 1.3 KB and 1.6 µs. Nobody can feel these
differences.

## Options

1. **React.** The most familiar. 44 KB heavier for nothing; the CSS and markup have to be translated.
2. **Svelte 5.** Styles live beside the markup, the markup is nearly HTML, so the mock-up moves almost as it is. Stable since
   October 2024.
3. **Solid 2.** A little faster, six weeks old and with a changed API.
4. **No framework.** The lightest; the order in fifteen windows would be kept by hand.

And for the scene: keep it, or rewrite it in **Threlte** (Three.js as Svelte components), or move it to **WebGPU**.

## Decision

Svelte 5 for the page. The scene stays plain Three.js 0.188 on WebGL behind the typed wrapper, **without Threlte**: it is already
written, it takes commands (`roll`, `move`, `raiseFlag`) and reports by callbacks, and it stays independent of the page. As
components it would be written a second time and tied to the framework, for nothing a player sees. WebGPU would need the ten
shaders and two patched materials again; on a test scene it was not faster.

## Consequences

- the scene does not change when the page does, and the other way round; `three` is imported in one folder only
- labels, bubbles, toasts and the tour are placed by the camera on every frame. They are one imperative module over the scene and
  not component state: a frame must not go through a framework
- text goes to the page as text. `{@html}` is not used anywhere: names are typed by other people
- one more compiler in the checks: `svelte-check` beside `tsc`. If it does not work with TypeScript 7.1, TypeScript 6 is taken;
  the pair was tried in task 1.1 and works
