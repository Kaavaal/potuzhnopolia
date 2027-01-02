<!-- The card the person has drawn: it holds the game until the press, its effect is played after it (design-spec.md
     section 11). -->
<script lang="ts">
import type { Drawn, GameView } from '../game/view.js';
import { cardEffect } from '../i18n/cards.js';
import { money } from '../i18n/money.js';
import { uk } from '../i18n/uk.js';
import { CARD_TEXT } from '../talk/places.js';
import { placeName } from './places.js';
import { settling } from './press.js';
import Sum from './Sum.svelte';
import TimeLeft from './TimeLeft.svelte';
import Window from './Window.svelte';

let {
  view,
  drawn,
  picture,
}: {
  view: GameView;
  drawn: Drawn;
  picture: ((canvas: HTMLCanvasElement, space: number, floors: number) => () => void) | undefined;
} = $props();

const effect = $derived(cardEffect(drawn.card, money));
</script>

<Window labelledby="drawn-title" describedby="drawn-text drawn-effect">
  <div class="drawn">
    <div class="show">
      <span
        class="pic"
        style:background-position="{((drawn.space % 8) / 7) * 100}% {(Math.floor(drawn.space / 8) / 4) * 100}%"
      ></span>
      {#if picture}
        <!-- a frame later: the window is open only then, and a closed one has no size to draw into -->
        <canvas
          {@attach (canvas) => {
            let stop: (() => void) | undefined;
            const frame = requestAnimationFrame(() => (stop = picture(canvas, drawn.space, 0)));
            return () => {
              cancelAnimationFrame(frame);
              stop?.();
            };
          }}
        ></canvas>
      {/if}
    </div>
    <div class="words">
      <h2 id="drawn-title">{placeName(drawn.space)}</h2>
      <p class="text" id="drawn-text">{CARD_TEXT[drawn.card]}</p>
      <p class={['effect', effect.tone]} id="drawn-effect"><Sum say={(sum) => cardEffect(drawn.card, sum).text} /></p>
      <TimeLeft {view} line />
      <button class="primary" type="button" data-focus onclick={() => view.closeDrawn()} {@attach settling()}>
        {uk.sale.ok}
      </button>
    </div>
  </div>
</Window>

<style>
  .show {
    position: relative;
    aspect-ratio: 1.75;
    overflow: hidden;
    background: color-mix(in srgb, var(--color-tile) 28%, var(--color-surface));
  }
  .pic {
    position: absolute;
    left: 50%;
    top: 50%;
    translate: -50% -50%;
    height: 100%;
    aspect-ratio: 4 / 3;
    background: url(/img/spaces.webp) 0 0 / 800% 500%;
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .words {
    display: grid;
    align-content: center;
    gap: 10px;
    padding: 16px 20px 20px;
  }
  h2 {
    font:
      800 25px/1.12 var(--font-display);
    letter-spacing: -0.045em;
  }
  .text {
    font-size: 17px;
  }
  .effect {
    font:
      700 24px/1.2 var(--font-display);
    letter-spacing: -0.03em;
    font-variant-numeric: tabular-nums;
  }
  /* a phone on its side: the picture beside the words, so that the button is in sight */
  @media (max-height: 500px) {
    .drawn {
      display: grid;
      grid-template-columns: 40% minmax(0, 1fr);
    }
    .show {
      aspect-ratio: auto;
    }
  }
</style>
