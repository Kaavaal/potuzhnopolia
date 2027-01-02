<!-- A text with a sum: short to the eye, in full to a screen reader (design-spec.md section 2). -->
<script lang="ts">
import { inFull, money } from '../i18n/money.js';

// `short`: how the sum is written where ₴ has no room.
let { say, short = money }: { say: (sum: (amount: number) => string) => string; short?: (amount: number) => string } =
  $props();

const seen = $derived(say(short));
const heard = $derived(say(inFull));
</script>

{#if seen === heard}{seen}{:else}<span class="sum-of" data-heard={heard}><span aria-hidden="true">{seen}</span></span>{/if}

<style>
  /* what is only heard is no text of the page, so that it is not copied with it; it scrolls with its sum */
  .sum-of {
    position: relative;
  }
  .sum-of::after {
    content: attr(data-heard);
    position: absolute;
    left: 0;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
