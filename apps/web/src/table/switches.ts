// What the settings and the button of the sound reach outside the table: openGame.svelte.ts gives it.
export interface Switches {
  // «Тиша ботів».
  quiet(): boolean;
  setQuiet(on: boolean): void;
  // Lets hear how loud it is now: the effects, the town, or that the sound is on again.
  sample(what: 'fx' | 'city' | 'on'): void;
}
