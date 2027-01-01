<!-- The start screen: a name, a piece and a button for each length of the game (design-spec.md section 7). -->
<script lang="ts">
import { cleanName } from '@game/protocol';
import { type Mode, ROUND_LIMIT } from '@game/rules';
import { tick } from 'svelte';
import { uk } from '../i18n/uk.js';
import '../scene/still.css';
import { remember, remembered } from './me.js';
import { newGame } from './newGame.js';
import Person from './Person.svelte';
import Rules from './Rules.svelte';
import { zoomOf } from './zoom.js';

const me = $state(remembered());
// The table is for friends: the same two lengths open it.
let friends = $state(false);
// The length that is being asked for.
let busy = $state<Mode | null>(null);
let error = $state<string | null>(null);
const nameless = $derived(cleanName(me.name) === null);

async function start(event: SubmitEvent) {
  event.preventDefault();
  const name = cleanName(me.name);
  if (name === null || busy) return;
  // Enter in the name field presses the first button.
  const button = event.submitter as HTMLButtonElement;
  busy = button.value as Mode;
  error = null;
  const person = { name, piece: me.piece };
  remember(person);
  error = await newGame(person, busy, friends);
  if (error === null) return;
  busy = null;
  await tick();
  button.focus();
}

let form: HTMLFormElement;
async function invite() {
  friends = !friends;
  error = null;
  // The next press is the length.
  await tick();
  form.querySelector<HTMLElement>('.go:enabled')?.focus();
}

let rules = $state(false);

let width = $state(0);
let height = $state(0);
</script>

<svelte:window bind:innerWidth={width} bind:innerHeight={height} />

<div class="still behind" aria-hidden="true"><div class="still-board"></div></div>
<main style:--zoom={zoomOf(width, height)}>
  <form class="start" onsubmit={start} bind:this={form}>
    <h1>{uk.title}</h1>
    <p class="subtitle" aria-live="polite">{friends ? uk.friends.length : uk.start.subtitle}</p>
    <Person bind:name={me.name} bind:piece={me.piece} wrong={nameless ? uk.start.nameless : null} />
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="modes">
      <button
        class="primary go"
        type="submit"
        value="long"
        disabled={nameless || busy !== null}
        {@attach (button: HTMLElement) => button.focus({ preventScroll: true })}
      >
        {busy === 'long' ? uk.start.creating : uk.start.long}
        <small>{uk.start.longAbout(ROUND_LIMIT.long)}</small>
      </button>
      <button class="quiet go" type="submit" value="short" disabled={nameless || busy !== null}>
        {busy === 'short' ? uk.start.creating : uk.start.short}
        <small>{uk.start.shortAbout(ROUND_LIMIT.short)}</small>
        <small>{uk.start.shortGift}</small>
      </button>
    </div>
    <div class="more">
      <button class="ask" type="button" disabled={busy !== null} onclick={invite}>
        {friends ? uk.friends.alone : uk.friends.call}
      </button>
      <button class="ask" type="button" onclick={() => (rules = true)}>{uk.rules.title}</button>
    </div>
  </form>
  {#if rules}<Rules mode="long" onclose={() => (rules = false)} />{/if}
</main>

<style>
  .behind {
    position: fixed;
  }
  .behind::after {
    content: "";
    position: absolute;
    inset: 0;
    background: color-mix(in srgb, var(--color-border) 28%, transparent);
  }
  main {
    position: fixed;
    inset: 0;
    display: grid;
    overflow: auto;
    padding: calc(12px + env(safe-area-inset-top)) calc(12px + env(safe-area-inset-right)) calc(12px + env(safe-area-inset-bottom))
      calc(12px + env(safe-area-inset-left));
  }
  .start {
    margin: auto;
    width: min(680px, 100%);
    zoom: var(--zoom);
    padding: 26px 28px 28px;
    border: 3px solid var(--color-border);
    border-radius: 24px;
    background: var(--color-surface);
    text-align: center;
    box-shadow: 0 7px 0 var(--color-border);
    position: relative;
  }
  h1 {
    font:
      800 clamp(27px, 5vw, 38px) / 1.05 var(--font-display);
    letter-spacing: -0.05em;
    overflow-wrap: anywhere;
  }
  .subtitle {
    margin-top: 6px;
    color: var(--color-text-muted);
    font-size: 16px;
  }
  .error {
    margin-bottom: 14px;
    padding: 8px 12px;
    border: 2px solid var(--color-loss);
    border-radius: 10px;
    color: var(--color-loss);
    font-weight: 600;
  }
  /* the two lengths are equal: the same size, side by side */
  .modes {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .go {
    min-height: 64px;
    padding-block: 10px;
    border-radius: 16px;
    font:
      800 21px/1.1 var(--font-display);
    letter-spacing: -0.03em;
    box-shadow: 0 5px 0 var(--color-border);
  }
  .go small {
    display: block;
    margin-top: 4px;
    font:
      600 14px/1.25 var(--font-text);
    letter-spacing: 0;
  }
  .more {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0 8px;
    margin-top: 14px;
  }
  .ask {
    min-height: 44px;
    padding: 0 16px;
    border-radius: 12px;
    font-weight: 600;
    font-size: 16px;
    text-decoration: underline;
    text-underline-offset: 4px;
  }
  .ask:hover:not(:disabled) {
    background: var(--color-hover);
  }
  @media (max-width: 760.98px) {
    .modes {
      grid-template-columns: 1fr;
    }
  }
  @media (max-width: 560px) {
    .start {
      padding: 20px 16px 22px;
    }
  }
  /* a phone on its side: the pieces beside the rest */
  @media (min-width: 600px) and (max-height: 500px) {
    .start {
      display: grid;
      grid-template-columns: 1fr 1fr;
      grid-template-rows: auto auto auto auto 1fr auto;
      column-gap: 20px;
      width: min(720px, 100%);
      padding: 14px 18px 18px;
    }
    .start > :global(*) {
      grid-column: 1;
    }
    /* one line in half the window */
    h1 {
      font-size: 27px;
    }
    /* said with `.start >` too, so that the rule above does not win over it */
    .start > :global(fieldset) {
      grid-area: 1 / 2 / 6 / 3;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin: 0;
    }
    .start > .modes {
      grid-area: 6 / 1 / 7 / 3;
      grid-template-columns: 1fr 1fr;
      margin-top: 10px;
    }
    .go {
      min-height: 54px;
      padding: 5px 8px 6px;
      font-size: 18px;
    }
    .go small {
      margin-top: 1px;
      font-size: 13px;
    }
    /* beside the pieces there is room for them under the name */
    .start > .more {
      grid-area: 5 / 1 / 6 / 2;
      align-self: end;
      margin-top: 4px;
    }
  }
</style>
