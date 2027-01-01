<!-- The table before the game (design-spec.md section 18): the link, the four seats, and what the one who looks at it can
     do: start, sit down or wait. -->
<script lang="ts">
import { cleanName, PIECES, sameName } from '@game/protocol';
import { type Piece, ROUND_LIMIT, type SeatId } from '@game/rules';
import { tick, untrack } from 'svelte';
import { ApiError, takeSeat, tokenFor } from '../api/client.js';
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import { PHONE } from '../scene/index.js';
import { go } from './go.js';
import { remember, remembered } from './me.js';
import Person from './Person.svelte';
import { settling } from './press.js';
import Token from './Token.svelte';
import Window from './Window.svelte';

let { view, table, gameId }: { view: GameView; table: NonNullable<GameView['gathering']>; gameId: string } = $props();

const people = $derived(table.seats.filter((seat) => seat !== null));
const host = $derived(table.seats[table.host]?.name ?? '');
const seated = $derived(table.yourSeat !== null);
// From the press until the room has named the seat or refused it: who sat here before, as this person may already be
// among `people`.
let sitting = $state.raw<typeof people | null>(null);
$effect(() => {
  if (seated) sitting = null;
});
const others = $derived(sitting ?? people);
const full = $derived(others.length === table.seats.length);

function noteOf(seat: number): string {
  const person = table.seats[seat];
  if (!person) return uk.friends.free;
  const mine = seat === table.yourSeat;
  if (!person.online && !mine) return uk.standings.offline;
  const who = [mine && uk.friends.you, seat === table.host && uk.friends.host].filter(Boolean);
  return who.join(', ') || uk.friends.here;
}

// The address of the game and nothing else: the token never leaves this browser.
const link = $derived(`${location.origin}/g/${gameId}`);
const shares = matchMedia(PHONE).matches && 'share' in navigator;
let field: HTMLInputElement;
let copied = $state<string | null>(null);
async function copy() {
  copied = null;
  try {
    await navigator.clipboard.writeText(link);
    copied = uk.friends.copied;
  } catch {
    // Not allowed, or a page without https: the old way, and at the worst the person copies what is selected.
    field.focus();
    field.select();
    copied = document.execCommand('copy') ? uk.friends.copied : uk.friends.byHand;
  }
}
// Closed without sending is no failure.
const share = () => navigator.share({ title: uk.title, url: link }).catch(() => {});

const me = $state(remembered());
// What the room refused before this page heard who sat down.
let refused = $state<{ name?: string; piece?: Piece }>({});
const taken = $derived([...others.map((person) => person.piece), ...(refused.piece ? [refused.piece] : [])]);
let moved = $state(false);
function nextPiece(first: boolean) {
  if (!taken.includes(me.piece)) return;
  me.piece = PIECES.find((piece) => !taken.includes(piece)) ?? me.piece;
  moved = !first;
}
nextPiece(true);
$effect(() => {
  void taken;
  untrack(() => nextPiece(false));
});
const wrong = $derived.by(() => {
  const name = cleanName(me.name);
  if (name === null) return uk.start.nameless;
  const same = others.find((person) => sameName(person.name, name))?.name ?? refused.name;
  return same && sameName(same, name) ? uk.friends.nameTaken(same) : null;
});

let error = $state<string | null>(null);
let watching = $state(false);
// The seat may have been taken in another tab of this browser: then it is the same person.
const before = untrack(() => tokenFor(gameId));
const elsewhere = () => !seated && tokenFor(gameId) !== before;

async function sit(event: SubmitEvent) {
  event.preventDefault();
  const name = cleanName(me.name);
  if (name === null || wrong || sitting) return;
  if (elsewhere()) return view.sat();
  sitting = people;
  error = null;
  const person = { name, piece: me.piece };
  try {
    await takeSeat(gameId, person);
    remember(person);
    view.sat();
  } catch (failure) {
    sitting = null;
    const code = failure instanceof ApiError ? failure.code : 'internal';
    if (code === 'name_taken') refused = { ...refused, name };
    else if (code === 'piece_taken') refused = { ...refused, piece: person.piece };
    // Of a full table and of a game that has started the room tells every page itself.
    else if (code !== 'full' && code !== 'started')
      error = uk.friends[code === 'too_many_requests' ? 'tooMany' : 'failed'];
  }
}

// What the person can do has changed: the focus goes to the first thing of it.
const part = $derived(seated ? 'seated' : watching ? 'watching' : full ? 'full' : 'guest');
let shownPart = untrack(() => part);
let box: HTMLElement;
$effect(() => {
  if (part === shownPart) return;
  shownPart = part;
  void tick().then(() => box.querySelector<HTMLElement>('[data-focus]')?.focus());
});

let late = $state(false);
$effect(() => {
  if (view.connection === 'live') return;
  const timer = setTimeout(() => (late = true), 2000);
  return () => {
    clearTimeout(timer);
    late = false;
  };
});
</script>

<svelte:window onstorage={() => elsewhere() && view.sat()} />

<Window labelledby="gathering-title" wide>
  <div class={['gathering', { guest: part === 'guest' }]} bind:this={box}>
    <div class="table">
      <h2 id="gathering-title">{uk.friends.title}</h2>
      <p class="mode">{uk.result.otherLength[table.mode](ROUND_LIMIT[table.mode])}</p>
      <div class="link">
        <input
          bind:this={field}
          value={link}
          readonly
          aria-label={uk.friends.link}
          onfocus={(event) => event.currentTarget.select()}
        />
        {#if shares}<button class="quiet" type="button" onclick={share}>{uk.friends.send}</button>{/if}
        <button class="quiet" type="button" data-focus={part !== 'guest' && part !== 'full' ? '' : undefined} onclick={copy}>
          {copied === uk.friends.copied ? copied : uk.friends.copy}
        </button>
        <p class={copied === uk.friends.byHand ? 'hand' : 'sr'} role="status">{copied}</p>
      </div>
      <ol>
        {#each table.seats as person, seat}
          <li data-seat={seat} class={{ free: !person, me: seat === table.yourSeat }}>
            {#if person}
              <Token seat={seat as SeatId} piece={person.piece} />
              <b>{person.name}</b>
            {:else}
              <span class="empty"></span>
            {/if}
            <span class="note">{noteOf(seat)}</span>
          </li>
        {/each}
      </ol>
      <p class="sr" aria-live="polite">{uk.friends.atTable(people.map((person) => person.name))}</p>
    </div>

    <div class="do">
      {#if late}<p class="lost" role="status">{uk.connection.lost}</p>{/if}
      {#if part === 'guest'}
        <form onsubmit={sit}>
          <Person
            bind:name={me.name}
            bind:piece={() => me.piece, (piece) => {
              me.piece = piece;
              moved = false;
            }}
            {wrong}
            {taken}
            moved={moved ? uk.friends.pieceTaken : null}
          />
          {#if error}<p class="error" role="alert">{error}</p>{/if}
          <button class="primary" type="submit" data-focus disabled={sitting !== null || wrong !== null}>
            {sitting ? uk.friends.sitting : uk.friends.sit}
          </button>
        </form>
      {:else if part === 'full'}
        <p>{uk.friends.full}</p>
        <button class="primary" type="button" data-focus onclick={() => (watching = true)}>{uk.friends.watch}</button>
      {:else if table.yourSeat === table.host}
        <button class="primary" type="button" disabled={!view.ready} onclick={() => view.start()} {@attach settling()}>
          {uk.friends.start}
        </button>
        {#if !full}<p class="bots">{uk.friends.bots}</p>{/if}
      {:else}
        <p class="waiting" role="status">{uk.friends.waiting(host)}</p>
      {/if}
      <button class="home" type="button" onclick={() => go('/')}>{uk.connection.home}</button>
    </div>
  </div>
</Window>

<style>
  .gathering {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    padding: 24px 28px 14px;
    font-size: 16px;
  }
  .table {
    min-width: 0;
  }
  h2 {
    font:
      800 clamp(22px, 5vw, 28px) / 1.15 var(--font-display);
    letter-spacing: -0.04em;
  }
  .mode {
    margin-top: 4px;
    color: var(--color-text-muted);
  }
  .link {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 14px 0 12px;
  }
  .link input {
    flex: 1 1 220px;
    min-width: 0;
    height: 48px;
    padding: 0 12px;
    border: 2px solid var(--color-border);
    border-radius: 12px;
    background: var(--color-surface);
    color: var(--color-text);
    font:
      500 16px/1 var(--font-text);
    text-overflow: ellipsis;
  }
  .link .quiet {
    flex: 0 1 auto;
    min-height: 48px;
  }
  .hand {
    flex: 1 0 100%;
    font-size: 15px;
  }
  li {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 48px;
    padding: 4px 10px;
    --tok: 32px;
  }
  li + li {
    border-top: 1px solid var(--color-divider);
  }
  li.me {
    background: color-mix(in srgb, var(--color-seat) 9%, var(--color-surface));
    box-shadow: inset 4px 0 var(--color-seat);
  }
  .empty {
    flex: none;
    width: 32px;
    height: 32px;
    border: 2px dashed var(--color-text-muted);
    border-radius: 50%;
  }
  li b {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font:
      600 18px/1.3 var(--font-label);
  }
  .note {
    flex: none;
    margin-left: auto;
    color: var(--color-text-muted);
    font-size: 15px;
  }
  .free .note {
    margin-left: 0;
  }
  .do {
    display: grid;
    align-content: start;
    gap: 8px;
    min-width: 0;
    text-align: center;
  }
  .do .primary {
    width: 100%;
    min-height: 58px;
  }
  .bots {
    color: var(--color-text-muted);
  }
  .waiting {
    padding: 10px 0;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .lost,
  .error {
    margin-bottom: 8px;
    padding: 8px 12px;
    border: 2px solid var(--color-loss);
    border-radius: 10px;
    color: var(--color-loss);
    font-weight: 600;
  }
  .home {
    justify-self: center;
    min-height: 44px;
    padding: 0 16px;
    border-radius: 12px;
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 4px;
  }
  .home:hover {
    background: var(--color-hover);
  }
  /* the seats are the news here: the fields are lower than on the start screen */
  .do :global(.nick) {
    margin-top: 0;
    width: 100%;
  }
  .do :global(fieldset) {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
    margin: 12px 0 14px;
  }
  .do :global(.face) {
    padding: 6px 4px 8px;
    font-size: 15px;
  }
  .do :global(.face img) {
    max-width: 62px;
    margin-bottom: 2px;
  }
  @media (max-width: 599.98px) {
    .gathering {
      gap: 12px;
      padding: 16px 14px 8px;
    }
    .link input {
      flex-basis: 100%;
    }
    .link .quiet {
      flex: 1 1 0;
      padding-inline: 8px;
    }
    .do :global(.face) {
      padding-inline: 2px;
      font-size: 13px;
    }
  }
  @media (max-width: 599.98px) and (max-height: 900px) {
    .guest .link {
      margin-block: 8px;
    }
    .guest li {
      min-height: 40px;
      padding-block: 2px;
      --tok: 28px;
    }
    .guest .empty {
      width: 28px;
      height: 28px;
    }
    .do :global(fieldset) {
      margin: 8px 0 10px;
    }
  }
  /* a phone on its side: what one can do stands beside the table */
  @media (min-width: 600px) and (max-height: 500px) {
    .gathering {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
      gap: 16px;
      padding: 10px 14px;
    }
    h2 {
      font-size: 20px;
    }
    .mode {
      margin-top: 0;
      font-size: 15px;
    }
    .link {
      margin: 6px 0;
    }
    .link input {
      flex-basis: 100%;
      height: 44px;
    }
    .link .quiet {
      flex: 1 1 0;
      min-height: 44px;
      padding-inline: 8px;
    }
    li {
      min-height: 40px;
      padding-block: 2px;
      --tok: 28px;
    }
    .empty {
      width: 28px;
      height: 28px;
    }
    .do {
      align-content: center;
      gap: 4px;
    }
    .do .primary {
      min-height: 48px;
    }
    .do :global(.nick input) {
      height: 44px;
      margin-top: 2px;
    }
    .do :global(fieldset) {
      gap: 5px;
      margin: 6px 0 8px;
    }
    .do :global(legend) {
      margin-bottom: 2px;
    }
    .do :global(.face) {
      padding: 2px 0 4px;
      font-size: 13px;
      letter-spacing: -0.02em;
    }
    .do :global(.face img) {
      max-width: 46px;
    }
  }
</style>
