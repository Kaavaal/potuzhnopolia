<!-- Over everything while the camera flies over the country: a press anywhere or any key ends it (design-spec.md
     section 5). -->
<script lang="ts">
import { uk } from '../i18n/uk.js';

let { onend }: { onend: () => void } = $props();

const MODIFIERS = ['Shift', 'Control', 'Alt', 'Meta'];
// The key does nothing else: not a throw of the dice, not the menu.
function key(event: KeyboardEvent) {
  if (MODIFIERS.includes(event.key) || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  onend();
}
</script>

<svelte:window onkeydowncapture={key} onresize={onend} />
<svelte:document onvisibilitychange={onend} />

<button
  type="button"
  aria-label={uk.camera.skipFlight}
  onclick={onend}
  {@attach (node: HTMLElement) => node.focus({ preventScroll: true })}
>
  <span class="plate">{uk.camera.skip}</span>
</button>

<style>
  button {
    position: fixed;
    z-index: 9;
    inset: 0;
    display: grid;
    place-items: end center;
    width: 100%;
    padding: 24px 24px calc(24px + env(safe-area-inset-bottom));
  }
  span {
    padding: 13px 24px;
    box-shadow: 0 4px 0 var(--color-border);
    font-weight: 600;
    font-size: 17px;
    zoom: var(--z, 1);
  }
  button:focus-visible {
    outline: 0;
    box-shadow: none;
  }
  button:focus-visible span {
    outline: 3px solid var(--color-border);
    outline-offset: 3px;
  }
</style>
