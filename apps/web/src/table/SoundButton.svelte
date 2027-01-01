<!-- Turns the sound off and on, beside the title. -->
<script lang="ts">
import { settings } from '../game/settings.svelte.js';
import { uk } from '../i18n/uk.js';
import type { Switches } from './switches.js';

let { switches }: { switches: Switches } = $props();

const on = $derived(settings.now.sound);
function toggle() {
  settings.set({ sound: !on });
  if (on) switches.sample('on');
}
</script>

<button
  type="button"
  aria-label={uk.settings.sound}
  aria-pressed={on}
  title={on ? uk.settings.turnOff : uk.settings.turnOn}
  onclick={toggle}
>
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path class="body" d="M3 9.500h4L12 5v14l-5-4.500H3z" />
    <path d={on ? 'M15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11' : 'm16 9.500 5 5m0-5-5 5'} />
  </svg>
</button>

<style>
  /* 44 px for a finger in a plate that stays as low as it is: the button reaches over its padding */
  button {
    display: grid;
    place-items: center;
    flex: none;
    width: 44px;
    height: 44px;
    margin: -6px -10px -6px -6px;
    border-radius: 9px;
  }
  button:hover {
    background: var(--color-hover);
  }
  svg {
    width: 24px;
    height: 24px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .body {
    fill: currentColor;
  }
  /* in the rail it stands on the line of the round */
  @media (min-width: 961px) and (min-aspect-ratio: 115/100), (min-width: 600px) and (max-height: 500px) {
    button {
      margin-block: -12px;
    }
  }
</style>
