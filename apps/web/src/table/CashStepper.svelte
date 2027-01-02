<!-- Cash of one side of a deal: − and +, which run while they are held, and a slider, in steps of the rules. -->
<script lang="ts">
import { TRADE_STEP } from '@game/rules';
import { inFull, money } from '../i18n/money.js';
import { uk } from '../i18n/uk.js';

let {
  label,
  none,
  steps,
  most,
  onset,
}: {
  // For a screen reader: whose cash and which way.
  label: string;
  // What stands there when there is no cash to give.
  none: string;
  steps: number;
  most: number;
  onset: (steps: number) => void;
} = $props();

const FIRST = 400;
const NEXT = 90;
// After this many steps of one hold it runs faster.
const SLOW = 14;
const FAST = 5;

const held = (by: 1 | -1) => (button: HTMLButtonElement) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => clearTimeout(timer);
  const down = (event: PointerEvent) => {
    if (event.button !== 0) return;
    let count = 0;
    const step = () => {
      if (button.disabled) return;
      onset(Math.max(0, Math.min(most, steps + by * (count > SLOW ? FAST : 1))));
      timer = setTimeout(step, count++ ? NEXT : FIRST);
    };
    stop();
    step();
  };
  // A press is counted by its beginning; a key and a screen reader have only the click.
  const click = (event: MouseEvent) => {
    if (event.detail === 0) onset(steps + by);
  };
  const ends = ['pointerup', 'pointercancel', 'blur'];
  button.addEventListener('pointerdown', down);
  button.addEventListener('click', click);
  for (const end of ends) addEventListener(end, stop);
  return () => {
    stop();
    button.removeEventListener('pointerdown', down);
    button.removeEventListener('click', click);
    for (const end of ends) removeEventListener(end, stop);
  };
};
</script>

<div class="cash">
  <button class="quiet" type="button" aria-label={uk.trade.less} disabled={steps === 0} {@attach held(-1)}>−</button>
  <label>
    <span aria-hidden="true">
      {#if steps}{uk.trade.cash} <b>{money(steps * TRADE_STEP)}</b>{:else}{most ? uk.trade.noCash : none}{/if}
    </span>
    <input
      type="range"
      min="0"
      max={most}
      step="1"
      value={steps}
      disabled={most === 0}
      aria-label={label}
      aria-valuetext={inFull(steps * TRADE_STEP)}
      oninput={(event) => onset(event.currentTarget.valueAsNumber)}
    />
  </label>
  <button class="quiet" type="button" aria-label={uk.trade.more} disabled={steps >= most} {@attach held(1)}>+</button>
</div>

<style>
  .cash {
    flex: none;
    display: grid;
    grid-template-columns: 52px minmax(0, 1fr) 52px;
    gap: 10px;
    align-items: center;
    /* little room over and under: the slider is a finger high and has its own */
    padding: 2px 4px 0;
    border-top: 1px solid var(--color-divider);
  }
  .quiet {
    min-height: 46px;
    padding: 0;
    font:
      700 22px/1 var(--font-text);
    /* a held finger selects nothing and opens no menu */
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
  label {
    display: block;
    font-weight: 600;
    font-size: 16px;
    line-height: 1.2;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  b {
    white-space: nowrap;
  }
  input {
    display: block;
    width: 100%;
    height: 44px;
    margin: 0;
    accent-color: var(--color-border);
    cursor: pointer;
  }
  /* the ring stays off the sum over it */
  input:focus-visible {
    outline-offset: -3px;
    box-shadow: none;
  }
  input:disabled {
    cursor: default;
  }
</style>
