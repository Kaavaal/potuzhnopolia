<!-- What the person chooses for this browser, working at once (design-spec.md section 3). The bots wait while it is open. -->
<script lang="ts">
import { untrack } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';
import { settings } from '../game/settings.svelte.js';
import type { GameView } from '../game/view.js';
import { uk } from '../i18n/uk.js';
import type { Camera } from './camera.js';
import Panel from './Panel.svelte';
import type { Switches } from './switches.js';

let {
  view,
  camera,
  switches,
  onclose,
}: {
  view: GameView;
  // Not there over the still board: it has no camera, one light and no events.
  camera: Camera | undefined;
  switches: Switches;
  onclose: () => void;
} = $props();

const now = $derived(settings.now);
const friends = $derived((view.shown?.seats.filter((seat) => seat.kind === 'human').length ?? 1) > 1);

const { cameras, lights, rares } = uk.settings;
type Names = Record<string, string>;
// Without a piece of one's own there is nothing to go with.
const modes = $derived<Names>(camera?.follows ? cameras : { all: cameras.all, far: cameras.far });

// The talk keeps its silence itself.
let quiet = $state(untrack(() => switches.quiet()));
function hush() {
  quiet = !quiet;
  switches.setQuiet(quiet);
}

// Whoever moves a volume wants to hear it: any but zero turns the sound on, a lower one too.
const louder = (bus: 'fx' | 'city', volume: number) =>
  settings.set({ [bus]: volume, ...(volume > 0 && { sound: true }) });
const percent = (volume: number) => (volume ? `${volume}%` : uk.settings.silent);
</script>

{#snippet choice<T extends string>(
  label: string,
  options: Partial<Record<T, string>>,
  chosen: T,
  pick: (value: T) => void,
  why?: string,
)}
  <p>{label}</p>
  <div class="choice" role="group" aria-label={label} aria-describedby={why && 'why'}>
    {#each Object.entries(options) as [value, name] (value)}
      <button
        type="button"
        aria-pressed={value === chosen}
        disabled={!!why && value !== chosen}
        onclick={() => pick(value as T)}
      >
        {name}
      </button>
    {/each}
  </div>
  {#if why}<p class="why" id="why">{why}</p>{/if}
{/snippet}

{#snippet volume(bus: 'fx' | 'city', label: string)}
  <label>
    {label} <output>{percent(now[bus])}</output>
    <input
      type="range"
      min="0"
      max="100"
      step="5"
      aria-label={label}
      aria-valuetext={percent(now[bus])}
      bind:value={() => now[bus], (volume) => louder(bus, volume)}
      onchange={() => switches.sample(bus)}
    />
  </label>
{/snippet}

<Panel title={uk.settings.title} {view} {onclose}>
  <div class="settings">
    {#if camera}
      <section aria-labelledby="settings-view">
        <h3 id="settings-view">{uk.settings.view}</h3>
        <div class="row">
          <span class="ic">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h11v10H3zM14 11l7-4v10l-7-4" /></svg>
          </span>
          <div>{@render choice(uk.settings.camera, modes, camera.mode, camera.choose)}</div>
        </div>
        <div class="row">
          <span class="ic">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"
              />
            </svg>
          </span>
          <div>{@render choice(uk.settings.light, lights, now.light, (light) => settings.set({ light }))}</div>
        </div>
        <!-- with reduced motion nothing happens in the world -->
        {#if !prefersReducedMotion.current}
          <div class="row">
            <span class="ic">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3c4 0 6 2.5 6 6 0 3-3 5-4.500 7h-3C9 14 6 12 6 9c0-3.500 2-6 6-6zM10 20h4" />
              </svg>
            </span>
            <div>{@render choice(uk.settings.rare, rares, now.rare, (rare) => settings.set({ rare }))}</div>
          </div>
        {/if}
      </section>
    {/if}
    <section aria-labelledby="settings-bots">
      <h3 id="settings-bots">{uk.settings.bots}</h3>
      <div class="row">
        <span class="ic">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18a9 9 0 1 1 16 0M12 14l4-5" /></svg>
        </span>
        <div>
          <label>
            {uk.settings.speed}: <output>{uk.settings.speeds[now.speed]}</output>
            <input
              type="range"
              min="0"
              max="3"
              step="1"
              aria-label={uk.settings.speed}
              aria-valuetext={uk.settings.speeds[now.speed]}
              bind:value={() => now.speed, (speed) => settings.set({ speed })}
            />
          </label>
          <div class="marks" aria-hidden="true">
            {#each uk.settings.speeds as name}<span>{name}</span>{/each}
          </div>
          {@render choice(
            uk.settings.after,
            { on: uk.settings.goOn, wait: uk.settings.wait },
            now.wait && !friends ? 'wait' : 'on',
            (value) => settings.set({ wait: value === 'wait' }),
            friends ? uk.settings.friends : undefined,
          )}
        </div>
      </div>
      <button class="switch" type="button" role="switch" aria-checked={quiet} onclick={hush}>
        <span class="ic">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11h-9l-4 4v-4H4zM3 3l18 18" /></svg>
        </span>
        {uk.settings.quiet}
        <span class="knob"></span>
      </button>
    </section>
    <section aria-labelledby="settings-sound">
      <h3 id="settings-sound">{uk.settings.sound}</h3>
      <div class="volumes">{@render volume('fx', uk.settings.fx)}{@render volume('city', uk.settings.city)}</div>
    </section>
  </div>
</Panel>

<style>
  .settings {
    /* a row has its own room at the sides, for the ground under the pointer */
    margin: 0 -8px;
    font-weight: 600;
    font-size: 16px;
    line-height: 1.3;
  }
  section + section {
    margin-top: 8px;
    border-top: 1px solid var(--color-divider);
    padding-top: 4px;
  }
  h3 {
    padding: 8px 8px 2px;
    color: var(--color-text-muted);
    font:
      15px/1.2 var(--font-label);
  }
  .row {
    display: flex;
    gap: 10px;
    padding: 8px 6px 4px 8px;
  }
  .row > div {
    flex: 1;
    min-width: 0;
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
  input {
    display: block;
    width: 100%;
    height: 44px;
    margin: -4px 0 -8px;
    border-radius: 8px;
    accent-color: var(--color-border);
    cursor: pointer;
  }
  .marks {
    display: flex;
    justify-content: space-between;
    margin-bottom: 8px;
    color: var(--color-text-muted);
    font:
      14px/1.2 var(--font-label);
  }
  .choice {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: auto;
    gap: 3px;
    margin-top: 3px;
    padding: 3px;
    border-radius: 10px;
    background: var(--color-hover);
  }
  .choice button {
    min-height: 44px;
    padding: 2px 4px;
    border-radius: 9px;
    font-weight: 600;
    font-size: 15px;
  }
  .choice button:hover:not(:disabled, [aria-pressed="true"]) {
    background: var(--color-surface);
  }
  .choice button[aria-pressed="true"] {
    background: var(--color-text);
    color: var(--color-surface);
  }
  .choice button:disabled {
    color: var(--color-text-muted);
  }
  .why {
    margin-top: 4px;
    color: var(--color-text-muted);
    font-weight: 500;
    font-size: 15px;
  }
  .switch {
    display: flex;
    align-items: center;
    gap: 11px;
    width: 100%;
    min-height: 52px;
    padding: 4px 8px;
    border-radius: 9px;
    text-align: left;
    font-weight: 600;
  }
  .switch:hover {
    background: var(--color-hover);
  }
  .knob {
    margin-left: auto;
    width: 42px;
    height: 24px;
    border: 2px solid var(--color-border);
    border-radius: 12px;
    background: var(--color-surface);
  }
  .knob::before {
    content: "";
    display: block;
    width: 14px;
    height: 14px;
    margin: 3px;
    border-radius: 50%;
    background: var(--color-border);
  }
  .switch[aria-checked="true"] .knob {
    background: var(--color-action);
  }
  .switch[aria-checked="true"] .knob::before {
    margin-left: 21px;
  }
  .volumes {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0 18px;
    padding: 4px 8px;
  }
  .volumes output {
    color: var(--color-text-muted);
    font-weight: 500;
  }
</style>
