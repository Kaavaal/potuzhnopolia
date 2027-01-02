<!-- The gift of a short game, before the first throw (design-spec.md section 7). -->
<script lang="ts">
import type { GameState } from '@game/rules';
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import type { Gift } from './gift.js';
import { placeName } from './places.js';
import { settling } from './press.js';
import TimeLeft from './TimeLeft.svelte';
import Token from './Token.svelte';
import Window from './Window.svelte';

let { view, shown, gift, onclose }: { view: GameView; shown: GameState; gift: Gift; onclose: () => void } = $props();

const seat = (id: number) => shown.seats[id] as GameState['seats'][number];
</script>

<Window labelledby="gift-title" describedby="gift-mine gift-third" {onclose}>
  <div class="gift">
    <h2 id="gift-title">{uk.gift.title(uk.groups[gift.district] as string)}</h2>
    <ul class="mine" id="gift-mine">
      {#each gift.places as space (space)}
        <li>
          <span class="pic" style:background-position="{((space % 8) / 7) * 100}% {(Math.floor(space / 8) / 4) * 100}%"
          ></span>
          <b>{placeName(space)}</b>
        </li>
      {/each}
    </ul>
    <p id="gift-third">{uk.gift.third(placeName(gift.third))}</p>
    <ul class="others">
      {#each gift.others as other (other.seat)}
        <li data-seat={other.seat}>
          <Token seat={other.seat} piece={seat(other.seat).piece} />
          <span>{uk.gift.other(seat(other.seat).name, other.places.map(placeName))}</span>
        </li>
      {/each}
    </ul>
    <TimeLeft {view} line />
    <button class="primary" type="button" data-focus onclick={onclose} {@attach settling()}>{uk.gift.go}</button>
  </div>
</Window>

<style>
  .gift {
    display: grid;
    gap: 14px;
    padding: 24px 24px 22px;
    text-align: center;
  }
  h2 {
    font:
      800 clamp(20px, 5vw, 24px) / 1.2 var(--font-display);
    letter-spacing: -0.04em;
  }
  .mine {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .mine li {
    display: grid;
    justify-items: center;
    align-content: start;
    gap: 4px;
    min-width: 0;
    padding: 8px 6px 10px;
    border-radius: 16px;
    background: var(--color-tile);
    font:
      600 17px/1.2 var(--font-label);
  }
  .pic {
    width: 100%;
    max-width: 180px;
    aspect-ratio: 4 / 3;
    background: url(/img/spaces.webp) 0 0 / 800% 500%;
  }
  .others {
    display: grid;
    gap: 6px;
    text-align: left;
  }
  .others li {
    display: flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
  }
  .others span {
    overflow-wrap: anywhere;
  }
  /* a phone on its side: the whole window in sight */
  @media (max-height: 500px) {
    .gift {
      gap: 4px;
      padding: 8px 16px 10px;
    }
    .pic {
      max-width: 76px;
    }
    .others {
      gap: 2px;
    }
  }
</style>
