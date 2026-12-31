<!-- A sum that runs to its new value, green going up and red going down. Money that comes in runs when the coins of the
layer over the board arrive. -->
<script lang="ts">
import { untrack } from 'svelte';
import { cubicOut } from 'svelte/easing';
import { prefersReducedMotion, Tween } from 'svelte/motion';
import { bare } from '../i18n/money.js';

let { value }: { value: number } = $props();

const shown = new Tween(
  untrack(() => value),
  { easing: cubicOut },
);
$effect(() => {
  const to = value;
  const still = prefersReducedMotion.current;
  untrack(() => void shown.set(to, { duration: still ? 0 : 700, delay: still || to <= shown.current ? 0 : 460 }));
});
const running = $derived(shown.current !== value);
// Steps of ten thousand, so that the digits do not flicker.
const now = $derived(running ? Math.round(shown.current / 10_000) * 10_000 : value);
</script>

<span class={{ up: running && value > shown.current, down: running && value < shown.current }}>{bare(now)}</span>
