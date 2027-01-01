<!-- The end of a game (design-spec.md section 12). Esc closes it to look at the board. -->
<script lang="ts">
import { MODES } from '@game/protocol';
import { type GameState, type Mode, ROUND_LIMIT } from '@game/rules';
import type { GameView } from '../game/view.js';
import { money } from '../i18n/money.js';
import { uk } from '../i18n/uk.js';
import { settling } from './press.js';
import { resultRows } from './result.js';
import Token from './Token.svelte';
import Window from './Window.svelte';

let {
  view,
  shown,
  bankruptRound,
  error,
  busy,
  onagain,
  onclose,
}: {
  view: GameView;
  shown: GameState;
  // Known only when this page saw the bankruptcy.
  bankruptRound: number | null;
  error: string | null;
  // The length that is being asked for.
  busy: Mode | null;
  onagain: (mode: Mode) => void;
  onclose: () => void;
} = $props();

const seat = (id: number) => shown.seats[id] as GameState['seats'][number];
const rows = $derived(resultRows(shown));
const first = $derived(rows.filter((row) => row.place === 1));
const mine = $derived(rows.find((row) => row.seat === view.yourSeat));
// A viewer sees the winner's.
const large = $derived(mine ?? rows[0]);
const top = $derived(rows[0]?.netWorth ?? 0);

const lengths = $derived([shown.mode, ...MODES.filter((mode) => mode !== shown.mode)]);

const title = $derived.by(() => {
  if (first.length > 1) return uk.result.draw(first.map((row) => seat(row.seat).name));
  const winner = rows[0];
  if (!winner) return '';
  const { name } = seat(winner.seat);
  return winner.seat === view.yourSeat ? uk.result.yours(name) : uk.result.winner(name);
});

const line = $derived.by(() => {
  if (!mine) return '';
  if (mine.bankrupt) return bankruptRound === null ? uk.result.lost : uk.result.bankrupt(bankruptRound);
  if (mine.place === 1) return first.length > 1 ? '' : uk.result.ahead(money(top - (rows[1]?.netWorth ?? top)));
  return uk.result.behind(mine.place as 2 | 3 | 4, money(top - mine.netWorth));
});
</script>

<Window labelledby="result-title" wide {onclose}>
  <div class="result">
    <h2 id="result-title">{title}</h2>
    {#if line}<p class="line">{line}</p>{/if}
    <p class="why">
      {shown.result?.reason === 'round_limit'
        ? uk.result.roundLimit(ROUND_LIMIT[shown.mode])
        : uk.result.lastStanding}
    </p>
    {#if large}
      <div class="large" data-seat={large.seat}>
        <img src="/img/piece-{seat(large.seat).piece}.webp" alt="" width="300" height="330" />
        <span>
          <b>{seat(large.seat).name}</b>
          <small>{uk.standings.rank(large.place)}, {uk.pieces[seat(large.seat).piece]}</small>
        </span>
        <strong>{money(large.netWorth)}</strong>
      </div>
    {/if}
    <ol>
      {#each rows as row (row.seat)}
        <li data-seat={row.seat}>
          <i class="bar" style:width="{top ? (row.netWorth / top) * 100 : 0}%"></i>
          <Token seat={row.seat} piece={seat(row.seat).piece} />
          <b class="who">{row.place}. {seat(row.seat).name}</b>
          <b class="worth">{money(row.netWorth)}</b>
          <small>
            {#if row.bankrupt}
              {uk.result.bankruptRow}
            {:else}
              <span>{uk.result.cash} {money(row.cash)}</span>
              <span>+ {uk.result.places} {money(row.places)}</span>
              <span>+ {uk.result.floors} {money(row.floors)}</span>
            {/if}
          </small>
        </li>
      {/each}
    </ol>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="again">
      {#if view.yourSeat === null}
        <button class="primary" type="button" data-focus onclick={() => onagain(shown.mode)} {@attach settling()}>
          {uk.connection.ownGame}
        </button>
      {:else}
        <!-- The length just played comes first. -->
        {#each lengths as mode (mode)}
          <button
            class={mode === shown.mode ? 'primary' : 'quiet'}
            type="button"
            data-focus={mode === shown.mode || undefined}
            disabled={busy !== null}
            onclick={() => onagain(mode)}
            {@attach settling()}
          >
            {#if busy === mode}
              {uk.start.creating}
            {:else}
              {mode === shown.mode ? uk.result.again[mode] : uk.result.otherLength[mode](ROUND_LIMIT[mode])}
            {/if}
          </button>
        {/each}
      {/if}
    </div>
  </div>
</Window>

<style>
  .result {
    display: grid;
    /* a long sum must not make the window wider than the phone */
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    padding: 26px 28px 24px;
  }
  h2 {
    overflow-wrap: anywhere;
    font:
      800 clamp(24px, 5vw, 29px) / 1.1 var(--font-display);
    letter-spacing: -0.04em;
  }
  .line {
    font-size: 16px;
  }
  .why {
    color: var(--color-text-muted);
  }
  .large {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 14px;
    padding: 12px 16px;
    border-radius: var(--radius-plate);
    background: color-mix(in srgb, var(--color-seat) 10%, var(--color-surface));
  }
  .large img {
    width: 70px;
    height: auto;
  }
  .large span {
    display: grid;
    min-width: 0;
  }
  .large b {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font:
      600 20px/1.2 var(--font-label);
  }
  .large small {
    color: var(--color-text-muted);
    font-size: 14px;
  }
  .large strong {
    margin-left: auto;
    white-space: nowrap;
    font:
      800 22px/1.1 var(--font-display);
    letter-spacing: -0.03em;
  }
  ol {
    display: grid;
    gap: 6px;
  }
  li {
    position: relative;
    isolation: isolate;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 2px 10px;
    padding: 6px 12px 6px 8px;
    border-radius: 10px;
    font-variant-numeric: tabular-nums;
    --tok: 30px;
  }
  .bar {
    position: absolute;
    z-index: -1;
    inset: 0 auto 0 0;
    border-radius: inherit;
    background: color-mix(in srgb, var(--color-seat) 18%, var(--color-surface));
  }
  .who {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .worth {
    white-space: nowrap;
  }
  li small {
    grid-column: 2 / -1;
    display: flex;
    flex-wrap: wrap;
    gap: 0 6px;
    color: var(--color-text);
    font:
      14px/1.3 var(--font-label);
  }
  li small span {
    white-space: nowrap;
  }
  .error {
    padding: 8px 12px;
    border: 2px solid var(--color-loss);
    border-radius: 10px;
    color: var(--color-loss);
  }
  .again {
    display: grid;
    gap: 10px;
    margin-top: 4px;
  }
  /* a phone on its side: the four rows beside the rest, so that both buttons are in sight */
  @media (min-width: 600px) and (max-height: 500px) {
    .result {
      grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
      gap: 4px 12px;
      padding: 10px 12px 12px;
    }
    .result > * {
      grid-column: 1;
    }
    .result > ol {
      grid-area: 1 / 2 / 7 / 3;
      align-content: center;
    }
    h2 {
      font-size: 20px;
    }
    .line {
      font-size: 15px;
    }
    .large {
      gap: 4px 10px;
      padding: 6px 10px;
    }
    .large img {
      width: 40px;
    }
    li {
      gap: 1px 6px;
      padding: 4px 8px 4px 6px;
      font-size: 14px;
      --tok: 22px;
    }
    .again {
      gap: 7px;
      margin-top: 0;
    }
    .again button {
      min-height: 44px;
      font-size: 15px;
    }
  }
  @media (max-width: 599.98px) {
    .result {
      padding: 18px 14px 18px;
    }
    .large img {
      width: 54px;
    }
  }
</style>
