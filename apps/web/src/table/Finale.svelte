<!-- While the podium stands alone (design-spec.md section 12): any press or key goes on to the result. -->
<script lang="ts">
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import { settling } from './press.js';

let { view }: { view: GameView } = $props();

// Keys that only go with another one or move the focus.
const QUIET = ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab'];
// The button answers Enter and Space by itself, and not in its first moment.
const press = (node: HTMLElement) => {
  node.focus({ preventScroll: true });
  const key = (event: KeyboardEvent) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || QUIET.includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    node.click();
  };
  addEventListener('keydown', key, true);
  return () => removeEventListener('keydown', key, true);
};
</script>

<button
  class="skip"
  type="button"
  aria-label={uk.result.skipLabel}
  onclick={() => view.hurry()}
  {@attach settling()}
  {@attach press}
>
  <span class="plate">{uk.result.skip}</span>
</button>

<style>
  .skip {
    position: fixed;
    z-index: 8;
    inset: 0;
    display: grid;
    place-items: end center;
    padding-bottom: calc(24px + env(safe-area-inset-bottom));
    zoom: var(--zoom);
  }
  .skip:focus-visible {
    outline: 0;
    box-shadow: none;
  }
  span {
    display: grid;
    place-items: center;
    min-width: 160px;
    min-height: 50px;
    padding: 0 22px;
    font-weight: 600;
    font-size: 16px;
  }
  .skip:hover span {
    background: var(--color-hover);
  }
  .skip:focus-visible span {
    outline: 3px solid var(--color-border);
    outline-offset: 2px;
    box-shadow: 0 0 0 2px var(--color-focus-ring);
  }
</style>
