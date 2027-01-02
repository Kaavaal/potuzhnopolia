<!-- What is not a move of the game. M opens it, arrows walk in it, Esc closes it (design-spec.md section 3). -->
<script lang="ts" module>
export type MenuItem = 'places' | 'trade' | 'journal' | 'settings' | 'tour' | 'rules';
</script>

<script lang="ts">
import { uk } from '../i18n/uk.js';
import { go } from './go.js';
import { settling } from './press.js';

let {
  onopen,
  trade,
  held = false,
}: {
  onopen: (item: MenuItem) => void;
  // Why a trade is closed, null when it is open; undefined: not for this person.
  trade?: string | null | undefined;
  // The tour shows the list: it stays open whatever is pressed.
  held?: boolean;
} = $props();

// A later item is a line here, and its name in `MenuItem`.
const ITEMS: { id: MenuItem; name: string; about?: string; icon: string }[] = [
  { id: 'places', name: uk.menu.places, about: uk.menu.placesAbout, icon: 'M4 21V9l8-5 8 5v12zM9 21v-6h6v6' },
  { id: 'trade', name: uk.trade.title, about: uk.trade.about, icon: 'M4 9h15M15 5l4 4-4 4M20 16H5M9 12l-4 4 4 4' },
  {
    id: 'journal',
    name: uk.menu.journal,
    about: uk.menu.journalAbout,
    icon: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  },
  {
    id: 'settings',
    name: uk.settings.title,
    about: uk.settings.about,
    icon: 'M4 7h9M19 7h1M4 17h1M11 17h9M19 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0M11 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  },
  { id: 'tour', name: uk.tour.title, about: uk.tour.about, icon: 'M8 5v14l11-7z' },
  {
    id: 'rules',
    name: uk.rules.title,
    icon: 'M9 9a3 3 0 1 1 4 2.8c-.7.3-1 .9-1 1.7v.5M12 18v.1M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  },
];

const there = $derived(trade === undefined ? ITEMS.filter(({ id }) => id !== 'trade') : ITEMS);
const closed = (item: MenuItem) => (item === 'trade' && trade ? trade : null);

const aboutOf = (item: (typeof ITEMS)[number]) => closed(item.id) ?? item.about;

let open = $state(false);
let sure = $state(false);
let burger: HTMLButtonElement;
let list = $state<HTMLElement>();

function show(on: boolean, focus = true) {
  if (on === open) return;
  open = on;
  sure = false;
  if (!on && focus) burger.focus({ preventScroll: true });
}

const items = () => [...(list?.querySelectorAll('button') ?? [])];

function walk(event: KeyboardEvent) {
  if (event.key === 'Tab') return show(false, false);
  const all = items();
  const at = all.indexOf(document.activeElement as HTMLButtonElement);
  const to = {
    ArrowDown: at + 1,
    ArrowRight: at + 1,
    ArrowUp: at - 1,
    ArrowLeft: at - 1,
    Home: 0,
    End: all.length - 1,
  };
  const next = to[event.key as keyof typeof to];
  if (next === undefined) return;
  event.preventDefault();
  all[(next + all.length) % all.length]?.focus();
}

function key(event: KeyboardEvent) {
  if (event.key === 'Escape' && open) {
    event.preventDefault();
    return show(false);
  }
  if (event.code !== 'KeyM' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (document.querySelector('dialog[open]') || (event.target as Element).closest('input, textarea')) return;
  show(!open);
}

function choose(item: MenuItem) {
  if (closed(item)) return;
  // Focus first: the window gives it back to what had it.
  show(false);
  onopen(item);
}
</script>

<svelte:window
  onkeydown={key}
  onpointerdown={(event) => {
    if (!(event.target as Element).closest('.menu')) show(false, false);
  }}
/>

<div class="menu">
  <button
    bind:this={burger}
    class="burger plate"
    type="button"
    aria-haspopup="menu"
    aria-expanded={open || held}
    aria-keyshortcuts="M"
    onclick={() => show(!open)}
  >
    <svg viewBox="0 0 24 16" aria-hidden="true"><path d="M2 2h20M2 8h20M2 14h20" /></svg>
    {uk.menu.open}
  </button>
  {#if open || held}
    <div
      class="list plate"
      role="menu"
      tabindex="-1"
      aria-label={uk.menu.open}
      bind:this={list}
      onkeydown={walk}
      {@attach (node: HTMLElement) => node.querySelector('button')?.focus({ preventScroll: true })}
    >
      {#each there as item (item.id)}
        <button
          type="button"
          role="menuitem"
          tabindex="-1"
          aria-disabled={closed(item.id) !== null || undefined}
          onclick={() => choose(item.id)}
        >
          <span class="ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={item.icon} /></svg></span>
          <span>{item.name}{#if aboutOf(item)}<small>{aboutOf(item)}</small>{/if}</span>
        </button>
      {/each}
      <hr />
      <button
        type="button"
        role="menuitem"
        tabindex="-1"
        class={{ sure }}
        onclick={() => (sure ? go('/') : (sure = true))}
        {@attach settling(sure)}
      >
        <span class="ic">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5" /></svg>
        </span>
        {#if sure}
          <span>{uk.menu.sure}<small>{uk.menu.sureAbout}</small></span>
        {:else}
          <span>{uk.menu.newGame}</span>
        {/if}
      </button>
    </div>
    <span class="sr" aria-live="polite">{sure ? `${uk.menu.sure} ${uk.menu.sureAbout}` : ''}</span>
  {/if}
</div>

<style>
  .menu {
    position: relative;
    display: grid;
  }
  .burger {
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 3px;
    min-height: 48px;
    box-shadow: 0 4px 0 var(--color-border);
    font:
      600 15px/1 var(--font-label);
  }
  .burger svg {
    width: 24px;
    height: 16px;
    stroke: currentColor;
    stroke-width: 3;
    stroke-linecap: round;
  }
  .burger:hover,
  .burger[aria-expanded="true"] {
    background: var(--color-action-hover);
  }
  .list {
    position: absolute;
    z-index: 7;
    right: 0;
    bottom: calc(100% + 10px);
    width: min(320px, calc(100vw - 16px));
    padding: 6px;
    box-shadow: 0 5px 0 var(--color-border);
    animation: pop 0.2s var(--ease);
  }
  .list button {
    display: flex;
    align-items: center;
    gap: 11px;
    width: 100%;
    min-height: 48px;
    padding: 4px 8px;
    border-radius: 9px;
    text-align: left;
    font-weight: 600;
    font-size: 16px;
    line-height: 1.2;
  }
  .list button:hover {
    background: var(--color-hover);
  }
  .list button:focus-visible {
    outline-offset: -3px;
    box-shadow: none;
  }
  small {
    display: block;
    color: var(--color-text-muted);
    font:
      14px/1.2 var(--font-text);
  }
  .ic {
    display: grid;
    place-items: center;
    flex: none;
    width: 34px;
    height: 34px;
    border: 2px solid var(--color-border);
    border-radius: 10px;
    background: var(--color-action);
    color: var(--color-text);
  }
  .list [aria-disabled="true"] {
    color: var(--color-text-muted);
    cursor: default;
  }
  .list [aria-disabled="true"] .ic {
    border-color: var(--color-text-muted);
    background: var(--color-disabled);
    color: var(--color-text-muted);
  }
  .ic svg {
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  hr {
    height: 1px;
    margin: 5px 8px;
    border: 0;
    background: var(--color-divider);
  }
  .list button.sure {
    background: var(--color-loss);
    color: var(--color-surface);
  }
  .sure small {
    color: var(--color-surface);
  }
  /* under the board it is as tall as the main button it stands beside */
  @media (max-width: 599.98px), (min-height: 500.02px) and (not ((min-width: 961px) and (min-aspect-ratio: 115/100))) {
    .burger {
      min-height: 64px;
    }
  }
  /* in the rail it opens beside itself */
  @media (min-width: 961px) and (min-aspect-ratio: 115/100), (min-width: 600px) and (max-height: 500px) {
    .burger {
      box-shadow: none;
      border-radius: 12px;
    }
    .list {
      right: auto;
      left: calc(100% + 8px);
      bottom: auto;
      top: 0;
    }
  }
  @media (min-width: 600px) and (max-height: 500px) {
    .burger {
      min-height: 44px;
    }
    .list {
      width: 264px;
      max-height: calc(100dvh - 14px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
      overflow: auto;
    }
  }
</style>
