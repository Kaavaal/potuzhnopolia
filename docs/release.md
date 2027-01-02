# Publishing

Nothing is published yet: when the game gets its address is the owner's decision. A publication is the head of `main`: the
Worker, the classes of the rooms and of the counter, and the built page, at `https://game.<subdomain>.workers.dev`.

## Once

1. Decide whether the names of real companies stay at a public address ([PRD.md](PRD.md) section 3).
2. A Cloudflare account on the **Workers Free** plan. No domain is needed.
3. In the dashboard open Workers & Pages and choose the `workers.dev` subdomain: a run in GitHub cannot ask for it. Note the
   account ID shown there.
4. Manage account → Account API tokens → Create Token, with Cloudflare's template **Edit Cloudflare Workers**, limited to this
   one account. It is more than the game takes: a token with only Account → Workers Scripts → Edit should do, not tried.
5. In the GitHub repository, Settings → Environments → New environment **`production`**. Deployment branches and tags:
   selected, only `main`. Environment secrets: `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Do this before the first
   run: GitHub creates a missing environment by itself, open to every branch. A required reviewer may be added; the run then
   asks twice.

The token goes nowhere else: not into a file of the repository, not into a message.

## Publish

Before it, run the browser tests in WebKit and Firefox, CI runs only Chromium ([design-spec.md](design/design-spec.md)
section 15):

```sh
pnpm --filter @game/web exec playwright install webkit firefox   # once
BROWSER=webkit pnpm test:game && BROWSER=webkit pnpm --filter @game/web test:browser
BROWSER=firefox pnpm test:game && BROWSER=firefox pnpm --filter @game/web test:browser
```

Actions → **release** → Run workflow, branch `main` (or `gh workflow run release.yml --ref main`). The run stops at once on
another branch or without the two secrets, runs the jobs of CI on that commit, publishes it and asks `/health` of the address.
It refuses when `main` has moved on meanwhile: start it again.

The same from a laptop, on a clean checkout of `main`:

```sh
pnpm install
pnpm run release --dry-run                            # builds and bundles, needs no account, uploads nothing
pnpm --filter @game/server exec wrangler login        # once, opens the browser
pnpm run release
```

## See that it works

- the run is green, its `publish` job links to the address. The first address of a new subdomain may take some minutes to
  answer: if only the last step failed, open `/health` later
- `/health` answers `{"ok":true}`; open the address and play a game
- `/metrics` counts it; for the dashboard see [monitoring/](../monitoring/README.md)

## Go back

```sh
pnpm --filter @game/server exec wrangler deployments list      # the last 10, each says "commit <sha>"
pnpm --filter @game/server exec wrangler rollback <version-id> --message "why"
```

The Worker and the page go back together. What does not:

- **the classes of the rooms and of the counter**: Cloudflare refuses to roll back past a change of `migrations` in
  `apps/server/wrangler.jsonc`. Then the way is forward: a fix in `main`, published
- **the data**: rooms and the counter keep what the newer code wrote, new schema steps too, and the older code meets it as it is
- **`main`**: it still has the bad commit, the next publication brings it back unless it is reverted

## What the free plan allows

Daily limits reset at 00:00 UTC. Above one of them the game stops answering until then; no bill comes. Files of the page are
free and unlimited. Limits from Cloudflare's pages on
[Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) and
[Workers](https://developers.cloudflare.com/workers/platform/limits/), read on 2027-01-02.

| A day, free | What the game takes of it | Source |
| --- | --- | --- |
| 100 000 rows written, the tightest | creating a game 16, an action 2 or 3, one more when the room slept, the counter at most 6 a game. At least 25 000 actions, or 50 to 80 games (300 to 500 actions a game is a guess) | [ADR-0007](adr/0007-a-room-on-durable-objects-node-as-the-spare.md), [data-model.md](data-model.md), counted in the local engine |
| 5 million rows read | each request of `/metrics` reads the whole counter: at one a minute, enough for about 3 400 stored games | [data-model.md](data-model.md) |
| 100 000 requests, of Workers and of Durable Objects each; 13 000 GB-s | not measured. A room sleeps while people think | |
| 5 GB stored, in total, not a day | not measured. Nothing deletes a finished game | |

The limit of 30 new games and seats a minute from one address slows a careless script, it does not guard the day: at that rate
the written rows are gone in about 3.5 hours ([architecture.md](architecture.md) section 15).

## Switch it off

- **for a while**: dashboard → Workers & Pages → `game` → Settings → Domains & Routes → disable `workers.dev`. Games are kept.
  The next publication switches it on again
- **no more publications**: delete the token in Cloudflare
- **for good**: `pnpm --filter @game/server exec wrangler delete`. The Worker goes, and every stored game and the counter with
  it; nothing brings them back
