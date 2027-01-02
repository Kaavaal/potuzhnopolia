<!-- Further, nearer and back to the usual view, with the keys of the camera (design-spec.md section 5). On a phone two
     fingers do it, and only the way back is a button. -->
<script lang="ts">
import { untrack } from 'svelte';
import { uk } from '../i18n/uk.js';
import type { Camera } from './camera.js';

let { camera }: { camera: Camera } = $props();

let nearer: HTMLButtonElement;
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

// Ctrl and + stay with the browser.
function key(event: KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
  if (document.querySelector('dialog[open]')) return;
  const arrow = ARROWS[event.key];
  if (arrow) {
    event.preventDefault();
    camera.pan(...arrow);
  } else if (event.key === '+' || event.key === '=') camera.step(1);
  else if (event.key === '-' || event.key === '_' || event.key === '\u2212') camera.step(-1);
  else if (event.key === '0') camera.home();
  else if (event.key === ' ' && !event.repeat) camera.grab(true);
}

// Pressed by a pointer it goes on while it is held; the click of a keyboard is one step.
const held = (direction: 1 | -1) => ({
  onpointerdown(event: PointerEvent) {
    if (event.button) return;
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
    camera.hold(direction);
  },
  onpointerup: () => camera.hold(0),
  onlostpointercapture: () => camera.hold(0),
  onclick(event: MouseEvent) {
    if (!event.detail) camera.step(direction);
  },
  oncontextmenu: (event: Event) => event.preventDefault(),
});

// They go with the finale: what is held at that moment is let go.
$effect(() => {
  // Once: a step of the zoom is not their end.
  const { hold, grab } = untrack(() => camera);
  return () => {
    hold(0);
    grab(false);
  };
});

function home(event: MouseEvent) {
  // The button goes with the press: the keyboard keeps its place.
  if (!event.detail) nearer.focus({ preventScroll: true });
  camera.home();
}
</script>

<svelte:window
  onkeydown={key}
  onkeyup={(event) => event.key === ' ' && camera.grab(false)}
  onblur={() => camera.grab(false)}
/>

<div class="camera" role="group" aria-label={uk.camera.label}>
  <button
    class="plate"
    type="button"
    aria-label={uk.camera.further}
    aria-keyshortcuts="-"
    aria-disabled={camera.farthest}
    {...held(-1)}
  >
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
  </button>
  <button
    class="plate"
    type="button"
    aria-label={uk.camera.nearer}
    aria-keyshortcuts="+"
    aria-disabled={camera.nearest}
    bind:this={nearer}
    {...held(1)}
  >
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
  </button>
  {#if camera.changed}
    <button class="plate home" type="button" aria-label={uk.camera.usual} aria-keyshortcuts="0" onclick={home}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" /></svg>
    </button>
  {/if}
</div>

<style>
  .camera {
    display: flex;
    gap: 6px;
  }
  button {
    display: grid;
    place-items: center;
    width: 50px;
    min-height: 48px;
    box-shadow: 0 4px 0 var(--color-border);
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
  button:hover {
    background: var(--color-action-hover);
  }
  button[aria-disabled="true"] {
    border-color: var(--color-text-muted);
    background: var(--color-disabled);
    box-shadow: none;
    color: var(--color-text-muted);
    cursor: default;
  }
  button:focus-visible {
    box-shadow:
      0 0 0 2px var(--color-focus-ring),
      0 4px 0 var(--color-border);
  }
  svg {
    width: 24px;
    height: 24px;
    fill: none;
    stroke: currentColor;
    stroke-width: 3;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  @media (max-width: 599.98px), (max-width: 760px) and (min-height: 500.02px), (min-width: 600px) and (max-height: 500px) {
    button:not(.home) {
      display: none;
    }
  }
</style>
