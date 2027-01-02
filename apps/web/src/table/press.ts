// A press just after a button has appeared or changed does nothing, so that a double click buys nothing
// (design-spec.md section 3). `{@attach settling(label)}` starts the wait again when the label changes.
export const SETTLES_IN = 450;

export const settling =
  (_changes?: unknown, ms = SETTLES_IN) =>
  (node: HTMLElement) => {
    const since = performance.now();
    const stop = (event: Event) => {
      if (performance.now() - since >= ms) return;
      event.preventDefault();
      event.stopPropagation();
    };
    // A held Enter repeats the press of a button: only its first counts.
    const once = (event: KeyboardEvent) => {
      if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
    };
    node.addEventListener('click', stop, true);
    node.addEventListener('keydown', once, true);
    return () => {
      node.removeEventListener('click', stop, true);
      node.removeEventListener('keydown', once, true);
    };
  };

export const focusFree = (node: HTMLElement) =>
  document.activeElement === document.body || !!node.closest('.card')?.contains(document.activeElement);
