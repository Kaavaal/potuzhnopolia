<!-- One text for both lengths; its numbers are the engine's (design-spec.md section 12). -->
<script lang="ts">
import { JAIL_FINE, MAX_FLOORS, type Mode, ROUND_LIMIT, SALARY } from '@game/rules';
import type { GameView } from '../game/view.js';
import { money } from '../i18n/money.js';
import { uk } from '../i18n/uk.js';
import Panel from './Panel.svelte';

let { view, mode, onclose }: { view?: GameView; mode: Mode; onclose: () => void } = $props();

const lines = $derived(
  uk.rules.lines({
    limit: ROUND_LIMIT[mode],
    salary: money(SALARY),
    fine: money(JAIL_FINE),
    floors: MAX_FLOORS,
    gift: mode === 'short',
  }),
);
</script>

<Panel title={uk.rules.title} {view} {onclose}>
  <ol>
    {#each lines as line}<li>{line}</li>{/each}
  </ol>
</Panel>

<style>
  li {
    padding: 10px 0;
    border-top: 1px solid var(--color-divider);
    font-size: 16px;
  }
  li:first-child {
    border: 0;
  }
</style>
