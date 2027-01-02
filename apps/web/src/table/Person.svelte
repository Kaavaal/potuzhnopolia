<!-- Who sits down: the name and the piece, on the start screen and at a friend's table. -->
<script lang="ts">
import { PIECES } from '@game/protocol';
import type { Piece } from '@game/rules';
import { uk } from '../i18n/uk.js';

let {
  name = $bindable(),
  piece = $bindable(),
  wrong = null,
  taken = [],
  moved = null,
}: {
  name: string;
  piece: Piece;
  // What is not right with the name.
  wrong?: string | null;
  // The pieces others have.
  taken?: readonly Piece[];
  // Why another piece is chosen than a moment ago.
  moved?: string | null;
} = $props();

const NAME_MAX = 12;

// The limit of the protocol counts characters, so an emoji is one, not two as `maxlength` has it.
function type(event: Event & { currentTarget: HTMLInputElement }) {
  const characters = [...event.currentTarget.value];
  name = characters.slice(0, NAME_MAX).join('');
  if (characters.length > NAME_MAX) event.currentTarget.value = name;
}
</script>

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
    aria-invalid={wrong !== null}
    aria-describedby={wrong === null ? undefined : 'nameless'}
  />
</label>
{#if wrong}<p class="nameless" id="nameless">{wrong}</p>{/if}
<fieldset>
  <legend>{uk.start.pieceLabel}</legend>
  <div class="faces">
    {#each PIECES as kind}
      <label class="face">
        <input type="radio" name="piece" value={kind} disabled={taken.includes(kind)} bind:group={piece} />
        <img src="/img/piece-{kind}.webp" alt="" width="300" height="330" />
        <span>{uk.pieces[kind]}</span>
      </label>
    {/each}
  </div>
</fieldset>
{#if moved}<p class="moved" role="status">{moved}</p>{/if}

<style>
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
    grid-template-columns: repeat(4, 1fr);
    gap: 10px;
    min-width: 0;
    margin: 18px 0 20px;
    padding: 0;
    border: 0;
  }
  /* not the fieldset itself: in WebKit its legend would take a cell among the pieces */
  .faces {
    display: grid;
    grid-template-columns: inherit;
    gap: inherit;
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
  .face:hover:not(:has(:disabled)) {
    background: color-mix(in srgb, var(--color-tile) 94%, var(--color-border));
  }
  .face input {
    position: absolute;
    /* over the picture, which a transform lifts */
    z-index: 1;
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
    content: "✓" / "";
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
  /* somebody else has it */
  .face:has(:disabled) {
    cursor: default;
    opacity: 0.4;
  }
  .face input:disabled {
    cursor: default;
  }
  .moved {
    margin-bottom: 14px;
    font-weight: 600;
  }
  @media (max-width: 560px) {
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
  /* a phone on its side */
  @media (min-width: 600px) and (max-height: 500px) {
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
  }
</style>
