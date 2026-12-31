# AGENTS.md

«Потужнополія»: a property-trading board game in the browser, against bots or with friends by a link. A course
project, interface in Ukrainian, documents and code in English.

The spec in [docs/](docs/README.md) is the one source of truth; start at its README. The order of work is
[docs/tasks.md](docs/tasks.md), the structure [docs/architecture.md](docs/architecture.md).

## Commands

- `pnpm install`, then `pnpm check`: format, types, tests, import rules. Green before every commit.
- `pnpm format` fixes the format, `pnpm lint:api` checks `openapi.yaml`.
- In a new git worktree run `scripts/worktree-env.sh` first.

## Rules no tool checks

- A rule of the game is decided only in `packages/rules`: no price, rent or phase check in `apps/`.
- State changes only in `evolve` (until the engine has the test "state equals the fold of events").
- Words for code, messages and interface come from [docs/glossary.md](docs/glossary.md).
- Text typed by a person is shown as text, stored with SQL parameters, never logged.
- Taxes, penalties and bad cards never name a company, and no line jokes about one.
- Versions in `package.json` are exact: add with `pnpm add -E`.
- Branch `<type>/<short-name>`, Conventional Commits with the package as scope, a test in the commit of the code it
  covers. Pull requests are drafts until checked; a person merges them.

## Review guidelines

Report P0 and P1 only, each with `file:line` and a way to trigger it.

P0, do not merge:

- Money appears or disappears, or cash can go below zero or become fractional.
- A browser can act for a seat that is not its own, or a player token reaches an address or a log.
- An applied schema step of a room is edited.
- A secret, a `.env` or a database file is committed.

P1, fix before merge:

- An `await` inside `room.act` between reading the version and writing the state.
- A rule is decided outside `packages/rules`, or state changes outside `evolve`.
- A test is deleted or weakened, or new behaviour has none.

Not a finding: missing accounts (decided), style, commit history.
