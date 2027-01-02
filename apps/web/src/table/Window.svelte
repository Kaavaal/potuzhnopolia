<!-- A window in the middle of the screen that keeps the focus inside. With `onclose` it also closes by Esc, «Back» of a
     phone and a press beside it; without, it waits for one of its own buttons. The focus goes back where it was. -->
<script lang="ts">
import type { Snippet } from 'svelte';
import { SETTLES_IN } from './press.js';

let {
  labelledby,
  describedby,
  onclose,
  wide = false,
  size,
  beside = false,
  asks = false,
  children,
}: {
  labelledby: string;
  // What a screen reader says after the title when the window opens: the page behind it is not heard any more.
  describedby?: string;
  onclose?: () => void;
  wide?: boolean;
  // The window of the menu: its head stays, the part under it scrolls; on a phone it is the whole screen. Not `offer`, it
  // is only wider than a plain one.
  size?: 'panel' | 'places' | 'trade' | 'offer';
  // Leaves the podium of the finale in sight: at the right on a wide window, else below.
  beside?: boolean;
  // Esc and «Back» are an answer here and a press beside is none; until the answer has come the window stays.
  asks?: boolean;
  children: Snippet;
} = $props();

const since = performance.now();
function leave() {
  if (performance.now() - since >= SETTLES_IN) onclose?.();
}

// A button that goes off or away under the focus gives it to what is left beside it, else to the title: a window that
// waits for an answer keeps the keyboard. Never to a text field: on a phone its keyboard would cover the window.
const ON = 'button:enabled, input:is([type="radio"], [type="range"]):enabled';
const gone = (node: Element) => !node.isConnected || node.matches(':disabled');
function held(dialog: HTMLDialogElement) {
  let last = dialog.contains(document.activeElement) ? document.activeElement : null;
  // What has the focus in place of one that went, and since when.
  let given: Element | null = null;
  let since = 0;
  const keep = () => {
    const at = document.activeElement;
    if (at !== document.body && !at?.matches(':disabled')) return;
    // A press beside everything takes the focus away too, and nothing is lost by it.
    if (last && !gone(last)) return;
    let near = last?.isConnected ? last : null;
    while (near && near !== dialog && !near.querySelector(ON)) near = near.parentElement;
    const title = dialog.querySelector('h2') as HTMLElement;
    const next = near && near !== dialog ? near.querySelector<HTMLElement>(ON) : title;
    if (next === title) title.tabIndex = -1;
    next?.focus({ preventScroll: true });
  };
  const seen = ({ target }: FocusEvent) => {
    given = last && gone(last) ? (target as Element) : null;
    since = performance.now();
    last = target as Element;
  };
  // A key that is still down, or comes down twice, was meant for the one that went. The mouse aims at what it presses.
  const early = (event: KeyboardEvent | MouseEvent) => {
    if (event.target !== given) return;
    const soon = performance.now() - since < SETTLES_IN;
    if (event instanceof KeyboardEvent) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (!soon && !event.repeat) {
        given = null;
        return;
      }
    } else if (event.detail > 0 || !soon) return;
    event.preventDefault();
    event.stopPropagation();
  };
  dialog.addEventListener('focusin', seen);
  dialog.addEventListener('keydown', early, true);
  dialog.addEventListener('click', early, true);
  const changes = new MutationObserver(keep);
  changes.observe(dialog, { subtree: true, childList: true, attributeFilter: ['disabled'] });
  return () => {
    changes.disconnect();
    dialog.removeEventListener('focusin', seen);
    dialog.removeEventListener('keydown', early, true);
    dialog.removeEventListener('click', early, true);
  };
}

const open = (dialog: HTMLDialogElement) => {
  const from = document.activeElement;
  const show = () => {
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-focus]')?.focus();
    dialog.scrollTop = 0;
  };
  const closed = () => {
    onclose?.();
    if (asks || !onclose) show();
  };
  show();
  dialog.addEventListener('close', closed);
  const free = held(dialog);
  return () => {
    free();
    dialog.removeEventListener('close', closed);
    dialog.close();
    // After the element is gone, so that the browser does not move the focus once more.
    queueMicrotask(() => from instanceof HTMLElement && from.isConnected && from.focus({ preventScroll: true }));
  };
};

// The close request of a dialog comes from the key: it is answered here, so that the page decides what closes.
function keydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return;
  event.preventDefault();
  event.stopPropagation();
  if (!event.repeat) leave();
}

function press(event: MouseEvent) {
  const dialog = event.currentTarget as HTMLDialogElement;
  const box = dialog.getBoundingClientRect();
  const beside =
    event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
  // A press on the backdrop is a press on the dialog itself; one made by the keyboard has no place.
  if (event.target === dialog && beside && !asks && event.detail > 0) leave();
}
</script>

<dialog aria-labelledby={labelledby} aria-describedby={describedby} class={[size, { wide, beside, menu: size && size !== 'offer' }]} onkeydown={keydown} onclick={press} {@attach open}>
  {@render children()}
</dialog>

<style>
  dialog {
    --room: calc(100vw - 24px - env(safe-area-inset-left) - env(safe-area-inset-right));
    inset: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
      env(safe-area-inset-left);
    margin: auto;
    padding: 0;
    width: min(500px, var(--room));
    max-width: none;
    max-height: calc(100dvh / var(--zoom) - 24px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
    zoom: var(--zoom);
    overflow: auto;
    overscroll-behavior: contain;
    border: 3px solid var(--color-border);
    border-radius: 22px;
    background: var(--color-surface);
    color: var(--color-text);
    box-shadow: 0 7px 0 var(--color-border);
    animation: pop 0.25s var(--ease);
  }
  dialog.wide {
    width: min(600px, var(--room));
  }
  dialog.menu[open] {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    container-type: inline-size;
  }
  dialog.places {
    width: min(
      1360px,
      calc(100vw / var(--zoom) - 48px - env(safe-area-inset-left) - env(safe-area-inset-right))
    );
  }
  dialog.trade {
    width: min(1120px, calc(100vw / var(--zoom) - 48px));
    height: min(790px, calc(100dvh / var(--zoom) - 32px));
    max-height: none;
  }
  dialog.offer {
    width: min(620px, var(--room));
  }
  /* a phone, upright and on its side */
  @media (max-width: 599.98px),
    (max-width: 760px) and (min-height: 500.02px),
    (min-width: 600px) and (max-height: 500px) {
    dialog.menu {
      inset: 0;
      width: 100vw;
      height: 100dvh;
      max-height: none;
      padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
        env(safe-area-inset-left);
      border: 0;
      border-radius: 0;
      box-shadow: none;
    }
  }
  dialog.beside {
    width: min(560px, var(--room));
    max-height: calc(68dvh / var(--zoom));
    margin-bottom: 14px;
  }
  @media (min-width: 900px) and (min-aspect-ratio: 115/100) {
    dialog.beside {
      max-height: calc(100dvh / var(--zoom) - 24px);
      margin: auto max(24px, 4vw) auto auto;
    }
  }
  @media (min-width: 600px) and (max-height: 500px) {
    dialog.beside {
      width: min(430px, 54vw);
      max-height: calc(100dvh - 18px - env(safe-area-inset-bottom));
      margin: auto 8px auto auto;
    }
  }
  /* under the thumb */
  @media (max-width: 599.98px), (max-width: 760px) and (min-height: 500.02px) {
    dialog.offer {
      margin-bottom: 10px;
    }
  }
  dialog::backdrop {
    background: color-mix(in srgb, var(--color-border) 55%, transparent);
  }
  :global(.finale) > dialog.beside::backdrop {
    background: linear-gradient(transparent 40%, color-mix(in srgb, var(--color-border) 30%, transparent));
  }
</style>
