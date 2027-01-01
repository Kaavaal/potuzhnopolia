<!-- The start screen: a name, a piece and a button for each length of the game (design-spec.md section 7). -->
<script lang="ts">
import { cleanName, PIECES } from '@game/protocol';
import { type Mode, type Piece, ROUND_LIMIT } from '@game/rules';
import { tick } from 'svelte';
import { uk } from '../i18n/uk.js';
import '../scene/still.css';
import { newGame } from './newGame.js';
import Rules from './Rules.svelte';
import { zoomOf } from './zoom.js';

const NAME_MAX = 12;
const REMEMBERED = 'me';

// The last name and piece; a browser that blocks storage starts with the defaults.
function remembered(): { name: string; piece: Piece } {
  const first = { name: uk.defaultName, piece: PIECES[0] as Piece };
  try {
    const saved = JSON.parse(localStorage.getItem(REMEMBERED) ?? '{}') as Partial<typeof first>;
    return {
      name: (typeof saved.name === 'string' && cleanName(saved.name)) || first.name,
      piece: PIECES.find((piece) => piece === saved.piece) ?? first.piece,
    };
  } catch {
    return first;
  }
}

const last = remembered();
let name = $state(last.name);
let piece = $state<Piece>(last.piece);
// The length that is being asked for.
let busy = $state<Mode | null>(null);
let error = $state<string | null>(null);
const nameless = $derived(cleanName(name) === null);

// The limit of the protocol counts characters, so an emoji is one, not two as `maxlength` has it.
function type(event: Event & { currentTarget: HTMLInputElement }) {
  const characters = [...event.currentTarget.value];
  name = characters.slice(0, NAME_MAX).join('');
  if (characters.length > NAME_MAX) event.currentTarget.value = name;
}

async function start(event: SubmitEvent) {
  event.preventDefault();
  const clean = cleanName(name);
  if (clean === null || busy) return;
  // Enter in the name field presses the first button.
  const button = event.submitter as HTMLButtonElement;
  busy = button.value as Mode;
  error = null;
  try {
    localStorage.setItem(REMEMBERED, JSON.stringify({ name: clean, piece }));
  } catch {
    // Not remembered, the game starts all the same.
  }
  error = await newGame({ name: clean, piece }, busy);
  if (error === null) return;
  busy = null;
  await tick();
  button.focus();
}

let rules = $state(false);

let width = $state(0);
let height = $state(0);
</script>

<svelte:window bind:innerWidth={width} bind:innerHeight={height} />

<div class="still behind" aria-hidden="true"><div class="still-board"></div></div>
<main style:--zoom={zoomOf(width, height)}>
  <form class="start" onsubmit={start}>
    <h1>{uk.title}</h1>
    <p class="subtitle">{uk.start.subtitle}</p>
    <label class="nick">
      {uk.start.nameLabel}
      <input
        value={name}
        oninput={type}
        onfocus={(event) => event.currentTarget.select()}
        name="name"
        autocomplete="nickname"
        spellcheck="false"
        enterkeyhint="go"
        aria-invalid={nameless}
        aria-describedby={nameless ? 'nameless' : undefined}
      />
    </label>
    {#if nameless}<p class="nameless" id="nameless">{uk.start.nameless}</p>{/if}
    <fieldset>
      <legend>{uk.start.pieceLabel}</legend>
      {#each PIECES as kind}
        <label class="face">
          <input type="radio" name="piece" value={kind} bind:group={piece} />
          <img src="/img/piece-{kind}.webp" alt="" width="300" height="330" />
          <span>{uk.pieces[kind]}</span>
        </label>
      {/each}
    </fieldset>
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
    <button class="ask" type="button" onclick={() => (rules = true)}>{uk.rules.title}</button>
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
  .nick {
    display: block;
    width: min(330px, 100%);
    margin: 18px auto 0;
    text-align: left;
    font-weight: 600;
  }
  .nick input {
    display: block;
    width: 100%;
    height: 52px;
    margin-top: 5px;
    padding: 0 14px;
    border: 2px solid var(--color-border);
    border-radius: 12px;
    background: var(--color-surface);
    color: var(--color-text);
    font:
      600 19px/1 var(--font-text);
  }
  .nameless {
    margin-top: 6px;
    color: var(--color-loss);
    font-weight: 600;
  }
  fieldset {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 10px;
    min-width: 0;
    margin: 18px 0 20px;
    padding: 0;
    border: 0;
  }
  legend {
    margin: 0 auto 8px;
    padding: 0;
    font-weight: 600;
  }
  .face {
    position: relative;
    display: grid;
    justify-items: center;
    padding: 12px 6px 11px;
    border-radius: 16px;
    background: var(--color-tile);
    cursor: pointer;
    font-weight: 600;
    font-size: 16px;
    line-height: 1.2;
  }
  .face:hover {
    background: color-mix(in srgb, var(--color-tile) 94%, var(--color-border));
  }
  .face input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
  }
  .face img {
    display: block;
    width: 100%;
    max-width: 132px;
    height: auto;
    aspect-ratio: 300 / 330;
    margin-bottom: 7px;
    transition: transform 0.25s var(--ease);
  }
  .face span::first-letter {
    text-transform: uppercase;
  }
  .face span {
    display: block;
  }
  .face:has(:checked) {
    background: var(--color-accent);
    box-shadow: inset 0 0 0 3px var(--color-border);
  }
  .face:has(:checked) img {
    transform: scale(1.06);
  }
  .face:has(:checked)::after {
    content: "✓";
    position: absolute;
    right: 8px;
    top: 8px;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    background: var(--color-text);
    color: var(--color-surface);
    font-size: 15px;
  }
  .face:has(:focus-visible) {
    outline: 3px solid var(--color-border);
    outline-offset: 3px;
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
  .ask {
    display: block;
    min-height: 44px;
    margin: 14px auto 0;
    padding: 0 16px;
    border-radius: 12px;
    font-weight: 600;
    font-size: 16px;
    text-decoration: underline;
    text-underline-offset: 4px;
  }
  .ask:hover {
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
    fieldset {
      grid-template-columns: 1fr 1fr;
    }
    .face img {
      max-width: 112px;
    }
  }
  /* with two buttons under them the pieces are smaller, so that both are in sight */
  @media (max-width: 560px) and (max-height: 900px) {
    .face {
      padding-block: 8px;
    }
    .face img {
      max-width: 78px;
    }
    .nick,
    fieldset {
      margin-top: 12px;
    }
  }
  /* a phone on its side: the pieces beside the rest */
  @media (min-width: 600px) and (max-height: 500px) {
    .start {
      display: grid;
      grid-template-columns: 1fr 1fr;
      grid-template-rows: auto auto auto auto 1fr auto auto;
      column-gap: 20px;
      width: min(720px, 100%);
      padding: 14px 18px 18px;
    }
    .start > * {
      grid-column: 1;
    }
    /* one line in half the window */
    h1 {
      font-size: 27px;
    }
    /* said with `.start >` too, so that the rule above does not win over it */
    .start > fieldset {
      grid-area: 1 / 2 / 6 / 3;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin: 0;
    }
    .face {
      padding: 3px 6px 4px;
      font-size: 15px;
    }
    .face img {
      max-width: 62px;
      margin-bottom: 0;
    }
    .nick {
      margin-top: 10px;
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
    .ask {
      grid-area: 7 / 1 / 8 / 3;
      margin-top: 8px;
    }
  }
  /* the lowest of them: «Правила» are in sight too */
  @media (min-width: 600px) and (max-height: 385px) {
    .start {
      padding-block: 10px 6px;
    }
    .face img {
      max-width: 50px;
    }
    .ask {
      margin-top: 6px;
    }
  }
</style>
