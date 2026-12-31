# 0006. The look moves in as modules, the page around it is rewritten

- **Status:** Proposed
- **Date:** 2026-12-30

## Context

The mock-up is approved and playable, but it is one HTML page: a 3D scene in its own file with an interface, and about 770
dense lines that mix markup, styles, a fake game, playback and browser events through shared globals. The rules in it are a
sketch: it starts in round 7, nobody goes bankrupt or builds, four cards out of eight exist. A review of its code (2026-12-31)
says the same: the scene is cleanly cut from the rules, the page and the rules cannot move.

## Options

1. **Grow the mock-up**: connect the page to a server and add what is missing. The fastest first week. Nothing in it can be
   tested without a browser, and every later slice edits the same file.
2. **Rewrite everything**, the scene in react-three-fiber too. Clean, and it risks approved visual work for no gain a person
   can see.
3. **Keep the modules, rewrite the page.** The scene, models, world, pieces, talk and styles move as they are behind a typed
   wrapper; the interface is written again in Svelte
   ([ADR-0008](0008-svelte-for-the-page-plain-three-for-the-scene.md)) against the real state.

## Decision

Option 3. The list of files and their fate is in [architecture.md](../architecture.md), section 12.

## Consequences

- the look does not drift: the scene's files are edited only for the gaps named there, each with a reason
- the scene stays JavaScript without types; the types are on the wrapper only
- the interface is compared with the mock-up by screenshots of the same moment at the same width
- hard parts of the page that work (placing labels, the tail of a bubble, room for a card) are carried over as functions with
  their numbers, not invented again
