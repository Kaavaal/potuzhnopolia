<!-- The end of a game (design-spec.md section 12). Esc closes it to look at the board. -->
<script lang="ts">
import { MODES } from '@game/protocol';
import { type GameState, type Mode, ROUND_LIMIT } from '@game/rules';
import { factsOf } from '../finale/facts.js';
import { winnersLine } from '../finale/line.js';
import { canShare, draw, fileOf, keep, pieceImage } from '../finale/picture.js';
import { firstSeats, resultRows } from '../finale/result.js';
import type { GameView } from '../game/view.js';
import { money } from '../i18n/money.js';
import { uk } from '../i18n/uk.js';
import type { Pad } from '../scene/index.js';
import { settling } from './press.js';
import Sum from './Sum.svelte';
import Token from './Token.svelte';
import Window from './Window.svelte';

// Where the window stands at the right (Window.svelte), else it is below.
const BESIDE = '(min-width:900px) and (min-aspect-ratio:115/100),(min-width:600px) and (max-height:500px)';

let {
  view,
  shown,
  bankruptRound,
  error,
  busy,
  onagain,
  onplace,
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
  // The room the window takes: the podium keeps to the rest.
  onplace: (pad: Partial<Pad>) => void;
  onclose: () => void;
} = $props();

type Write = (amount: number) => string;
const seat = (id: number) => shown.seats[id] as GameState['seats'][number];
const rows = $derived(resultRows(shown));
const first = $derived(firstSeats(shown));
const mine = $derived(rows.find((row) => row.seat === view.yourSeat));
// A viewer sees the winner's.
const large = $derived(mine ?? rows[0]);
const top = $derived(rows[0]?.netWorth ?? 0);

const lengths = $derived([shown.mode, ...MODES.filter((mode) => mode !== shown.mode)]);

const title = $derived.by(() => {
  if (first.length > 1) return uk.result.draw(first.map((id) => seat(id).name));
  const winner = rows[0];
  if (!winner) return '';
  const { name } = seat(winner.seat);
  return winner.seat === view.yourSeat ? uk.result.yours(name) : uk.result.winner(name);
});

const line = (sum: Write) => {
  if (!mine) return '';
  if (mine.bankrupt) return bankruptRound === null ? uk.result.lost : uk.result.bankrupt(bankruptRound);
  if (mine.place === 1 && first.length > 1) return uk.result.drawLine;
  const gap = mine.place === 1 ? top - (rows[1]?.netWorth ?? top) : top - mine.netWorth;
  if (gap === 0) return uk.result.byCash;
  if (mine.place === 1) return uk.result.ahead(sum(gap));
  return uk.result.behind(mine.place as 2 | 3 | 4, sum(gap));
};
const said = $derived(winnersLine(shown));

const factsIn = (sum: Write) => (large ? factsOf(shown, view.book, large.seat, view.yourSeat, sum) : []);
const facts = $derived(factsIn(money));

// The picture, drawn at the first press and kept for the next one.
const shares = canShare();
let picture: Promise<Blob> | null = null;
let making = $state(false);
let told = $state('');
let untold: ReturnType<typeof setTimeout> | undefined;
$effect(() => () => clearTimeout(untold));

async function make(): Promise<Blob | null> {
  if (!large || making) return null;
  const { name, piece } = seat(large.seat);
  const names = first.map((id) => seat(id).name);
  const won = first.length > 1 ? uk.result.picture.shared : uk.result.picture.won;
  clearTimeout(untold);
  told = '';
  making = true;
  try {
    picture ??= draw({
      seat: large.seat,
      piece,
      name,
      place: large.place,
      line: large.place === 1 ? won : uk.result.picture.wins(names),
      netWorth: money(large.netWorth),
      facts: factsOf(shown, view.book, large.seat, null),
      order: rows.map((row) => row.seat),
    });
    return await picture;
  } catch (error) {
    console.warn('the picture was not made', error);
    picture = null;
    tell(uk.result.notSaved);
    return null;
  } finally {
    making = false;
  }
}
function tell(text: string) {
  told = text;
  untold = setTimeout(() => (told = ''), 2200);
}
async function save() {
  const blob = await make();
  if (!blob) return;
  keep(blob);
  tell(uk.result.saved);
}
async function share() {
  const blob = await make();
  if (!blob) return;
  try {
    await navigator.share({ files: [fileOf(blob)], title: uk.title });
  } catch (error) {
    // The person has changed their mind; anything else leaves them the file.
    if ((error as Error).name === 'AbortError') return;
    keep(blob);
    tell(uk.result.saved);
  }
}

const place = (content: HTMLElement) => {
  const dialog = content.closest('dialog') as HTMLDialogElement;
  const measure = () => {
    const { left, top } = dialog.getBoundingClientRect();
    onplace(matchMedia(BESIDE).matches ? { right: innerWidth - left } : { bottom: innerHeight - top });
  };
  const sized = new ResizeObserver(measure);
  sized.observe(content);
  addEventListener('resize', measure);
  // It pops up from a little lower.
  dialog.addEventListener('animationend', measure);
  return () => {
    sized.disconnect();
    removeEventListener('resize', measure);
  };
};
</script>

<Window labelledby="result-title" describedby="result-line result-why" beside {onclose}>
  <div class="result" {@attach place}>
    <h2 id="result-title">{title}</h2>
    {#if said}<p class="said">«{said}»</p>{/if}
    {#if line(money)}<p class="line" id="result-line"><Sum say={line} /></p>{/if}
    <p class="why" id="result-why">
      {shown.result?.reason === 'round_limit'
        ? uk.result.roundLimit(ROUND_LIMIT[shown.mode])
        : uk.result.lastStanding}
    </p>
    {#if large}
      <div class="large" data-seat={large.seat}>
        <img src={pieceImage(seat(large.seat).piece, large.seat)} alt="" width="300" height="330" />
        <span>
          <b>{seat(large.seat).name}</b>
          <small>{uk.standings.rank(large.place)}, {uk.pieces[seat(large.seat).piece]}</small>
        </span>
        <strong><Sum say={(sum) => sum(large.netWorth)} /></strong>
      </div>
    {/if}
    <ol>
      {#each rows as row (row.seat)}
        <li data-seat={row.seat}>
          <i class="bar" style:width="{top ? (row.netWorth / top) * 100 : 0}%"></i>
          <Token seat={row.seat} piece={seat(row.seat).piece} />
          <b class="who">{row.place}. {seat(row.seat).name}</b>
          <b class="worth"><Sum say={(sum) => sum(row.netWorth)} /></b>
          <small>
            {#if row.bankrupt}
              {uk.result.bankruptRow}
            {:else}
              <span>{uk.result.cash} <Sum say={(sum) => sum(row.cash)} /></span>
              <span>+ {uk.result.places} <Sum say={(sum) => sum(row.places)} /></span>
              <span>+ {uk.result.floors} <Sum say={(sum) => sum(row.floors)} /></span>
            {/if}
          </small>
        </li>
      {/each}
    </ol>
    {#if facts.length > 0}
      <dl>
        {#each facts as { title, note }, i (title)}
          <div><dt>{title}</dt><dd><Sum say={(sum) => factsIn(sum)[i]?.value ?? ''} /><small>{note}</small></dd></div>
        {/each}
      </dl>
    {/if}
    <footer>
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
    <div class="keep">
      <button class="quiet" type="button" aria-disabled={making} onclick={save} {@attach settling()}>
        {making ? uk.result.making : told || uk.result.save}
      </button>
      {#if shares}
        <button class="quiet" type="button" aria-label={uk.result.share} title={uk.result.share} aria-disabled={making} onclick={share} {@attach settling()}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 15V3.5M7.500 8 12 3.500 16.500 8M6 12H4.500v8.500h15V12H18" />
          </svg>
        </button>
      {/if}
    </div>
    <p class="sr" role="status">{told}</p>
    </footer>
  </div>
</Window>

<style>
  .result {
    display: grid;
    /* a long sum must not make the window wider than the phone */
    grid-template-columns: minmax(0, 1fr);
    gap: 9px;
    padding: 20px 24px 0;
  }
  h2 {
    overflow-wrap: anywhere;
    text-wrap: balance;
    font:
      800 clamp(21px, 5vw, 27px) / 1.12 var(--font-display);
    letter-spacing: -0.045em;
  }
  .said {
    font-weight: 600;
    font-size: 16px;
  }
  .line {
    font-size: 16px;
  }
  .why {
    margin-top: -6px;
    color: var(--color-text-muted);
  }
  .large {
    display: grid;
    grid-template-columns: 66px minmax(0, 1fr) auto;
    align-items: center;
    gap: 12px;
    padding: 6px 16px 6px 8px;
    border-radius: 16px;
    background: color-mix(in srgb, var(--color-seat) 10%, var(--color-surface));
  }
  .large img {
    width: 66px;
    height: auto;
  }
  .large span {
    display: grid;
    gap: 2px;
  }
  .large b {
    overflow-wrap: anywhere;
    font:
      600 20px/1.15 var(--font-label);
  }
  .large small {
    color: var(--color-text-muted);
    font-size: 14px;
  }
  .large strong {
    white-space: nowrap;
    font:
      800 22px/1.1 var(--font-display);
    letter-spacing: -0.05em;
  }
  ol {
    display: grid;
    gap: 4px;
  }
  li {
    position: relative;
    isolation: isolate;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 1px 10px;
    padding: 5px 12px 5px 8px;
    border-radius: 10px;
    font-variant-numeric: tabular-nums;
    --tok: 28px;
  }
  .bar {
    position: absolute;
    z-index: -1;
    inset: 0 auto 0 0;
    border-radius: inherit;
    background: color-mix(in srgb, var(--color-seat) 18%, var(--color-surface));
  }
  li :global(.tok) {
    grid-row: 1 / 3;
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
    gap: 3px 6px;
    color: var(--color-text);
    font:
      14px/1.25 var(--font-label);
  }
  li small span {
    white-space: nowrap;
  }
  dl {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  dl div {
    padding: 7px 12px 8px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--color-tile) 70%, var(--color-surface));
  }
  dl div:last-child:nth-child(odd) {
    grid-column: 1 / -1;
  }
  dt {
    color: var(--color-text-muted);
    font-size: 14px;
    line-height: 1.25;
  }
  dd {
    margin: 2px 0 0;
    font-weight: 600;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }
  dd small {
    display: block;
    margin-top: 2px;
    font-size: 13px;
  }
  /* the buttons stay in sight while the rest is read */
  footer {
    position: sticky;
    z-index: 1;
    bottom: 0;
    display: grid;
    gap: 9px;
    margin: 0 -24px;
    padding: 12px 24px 18px;
    background: linear-gradient(transparent, var(--color-surface) 12px);
  }
  .error {
    padding: 8px 12px;
    border: 2px solid var(--color-loss);
    border-radius: 10px;
    background: var(--color-surface);
    color: var(--color-loss);
  }
  .again {
    display: grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    gap: 10px;
  }
  .again .primary {
    font-size: 16px;
  }
  .keep {
    display: flex;
    gap: 10px;
  }
  .keep button {
    min-height: 46px;
  }
  .keep :first-child {
    flex: 1;
  }
  .keep :nth-child(2) {
    display: grid;
    place-items: center;
    width: 54px;
    padding: 0;
  }
  .keep button[aria-disabled="true"] {
    color: var(--color-text-muted);
  }
  svg {
    width: 26px;
    height: 26px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  @media (max-width: 599.98px) {
    .result {
      gap: 7px;
      padding: 14px 14px 0;
    }
    .said,
    .line {
      font-size: 15px;
    }
    .large {
      grid-template-columns: 50px minmax(0, 1fr) auto;
      gap: 10px;
      padding: 4px 12px 4px 6px;
    }
    .large img {
      width: 50px;
    }
    .large strong {
      font-size: 19px;
    }
    dl {
      gap: 6px;
    }
    dl div {
      padding: 6px 9px 7px;
    }
    footer {
      gap: 7px;
      margin: 0 -14px;
      padding: 12px 14px 14px;
    }
    .again .primary {
      font-size: 15px;
    }
    .again .quiet {
      font-size: 15px;
    }
  }
  /* a phone on its side */
  @media (min-width: 600px) and (max-height: 500px) {
    .result {
      gap: 6px;
      padding: 12px 14px 0;
    }
    h2 {
      font-size: 19px;
    }
    .said,
    .line {
      font-size: 14px;
    }
    .large {
      grid-template-columns: 38px minmax(0, 1fr) auto;
      gap: 10px;
      padding: 3px 10px 3px 6px;
    }
    .large img {
      width: 38px;
    }
    .large b {
      font-size: 17px;
    }
    .large strong {
      font-size: 18px;
    }
    dl {
      gap: 6px;
    }
    dl div {
      padding: 6px 9px 7px;
    }
    footer {
      gap: 6px;
      margin: 0 -14px;
      padding: 10px 14px 12px;
    }
    .again button,
    .keep button {
      min-height: 44px;
      font-size: 14px;
    }
  }
</style>
