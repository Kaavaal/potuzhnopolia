<!-- The one yellow button: what mainButton() says, pressed. -->
<script lang="ts">
import { JAIL_FINE } from '@game/rules';
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import type { Main } from './mainButton.js';
import { settling } from './press.js';
import Sum from './Sum.svelte';
import TimeLeft from './TimeLeft.svelte';

let {
  view,
  main,
  held = false,
  onpress,
}: {
  view: GameView;
  main: Main;
  // The keyboard is on it: then it is only said to be off, so that the focus is not lost.
  held?: boolean;
  onpress: () => void;
} = $props();

// A string, not `main` itself: that one is new with every event, and the wait would begin again with each.
const changes = $derived(main.label + main.off);
</script>

<button
  class="roll {main.kind}"
  type="button"
  disabled={main.off && !held}
  aria-disabled={(main.off && held) || undefined}
  aria-describedby="pound"
  onclick={onpress}
  {@attach settling(changes)}
>
  {#if main.kind === 'move' && (main.action?.type ?? 'roll') === 'roll'}
    <svg class="dice" viewBox="0 0 42 42" aria-hidden="true">
      <g class="die">
        <rect x="3" y="9" width="24" height="24" rx="6" transform="rotate(-12 15 21)" />
        <rect x="21" y="16" width="18" height="18" rx="5" transform="rotate(14 30 25)" />
      </g>
      <circle cx="10" cy="17" r="2.6" />
      <circle cx="20" cy="25" r="2.6" />
      <circle cx="15" cy="21" r="2.6" />
      <circle cx="30" cy="25" r="2.6" />
    </svg>
  {/if}
  <span class="words">
    <span class="label">
      {#if main.action?.type === 'payFine'}<Sum say={(sum) => uk.button.payAndRoll(sum(JAIL_FINE))} />{:else}{main.label}{/if}
    </span>
    {#if main.seat !== undefined && view.left?.seat === main.seat}
      <span class="wait">{main.kind === 'friend' ? '· ' : ''}<TimeLeft {view} seat={main.seat} /></span>
    {/if}
  </span>
</button>

<style>
  .roll {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    width: 100%;
    min-height: 58px;
    margin-bottom: 4px;
    padding: 4px 10px;
    border: 2px solid var(--color-border);
    border-radius: var(--radius-plate);
    background: var(--color-action);
    box-shadow: 0 4px 0 var(--color-border);
    font:
      700 17px/1.15 var(--font-display);
    letter-spacing: -0.03em;
    transition:
      transform 0.12s,
      box-shadow 0.12s,
      background 0.2s;
  }
  /* the time goes under the words where it has no room beside them */
  .words {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    column-gap: 10px;
    min-width: 0;
  }
  /* a name of 12 wide letters is cut, the time after it never */
  .roll.friend {
    font-size: 16px;
  }
  .friend .words {
    flex-wrap: nowrap;
    column-gap: 6px;
  }
  .friend .label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .wait {
    flex: none;
    font-weight: 500;
    white-space: nowrap;
  }
  .roll:hover:not(:disabled, [aria-disabled]) {
    background: var(--color-action-hover);
  }
  .roll:active:not(:disabled, [aria-disabled]) {
    transform: translateY(4px);
    box-shadow: none;
  }
  .roll:disabled,
  .roll[aria-disabled] {
    background: var(--color-disabled);
    border-color: var(--color-text-muted);
    color: var(--color-text-muted);
    box-shadow: none;
  }
  .dice {
    flex: none;
    width: 34px;
    height: 34px;
    fill: currentColor;
  }
  .die {
    fill: var(--color-surface);
    stroke: var(--color-border);
    stroke-width: 2;
  }
  .skip:not(:disabled, [aria-disabled]) {
    background: var(--color-text);
    color: var(--color-surface);
  }
  .skip:hover:not(:disabled, [aria-disabled]) {
    background: color-mix(in srgb, var(--color-text) 85%, var(--color-surface));
  }
  .skip::after {
    content: "";
    flex: none;
    width: 22px;
    height: 18px;
    background: var(--color-accent);
    clip-path: polygon(0 0, 45% 50%, 45% 0, 100% 50%, 45% 100%, 45% 50%, 0 100%);
  }
  .skip:disabled::after,
  .skip[aria-disabled]::after {
    background: var(--color-text-muted);
  }
  @media (max-width: 599.98px), (min-height: 500.02px) and (not ((min-width: 961px) and (min-aspect-ratio: 115/100))) {
    .roll {
      min-height: 64px;
      font-size: 19px;
    }
    /* two lines of words and the time under them */
    .roll:has(.wait) {
      font-size: 17px;
    }
  }
  @media (min-width: 961px) and (min-aspect-ratio: 115/100) {
    .roll {
      min-height: 62px;
      font-size: 20px;
    }
  }
  @media (min-width: 600px) and (max-height: 500px) {
    .roll {
      min-height: 48px;
      font-size: 16px;
    }
  }
</style>
