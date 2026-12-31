# Monitoring

Prometheus reads `/metrics` of a game once a minute, Grafana shows one dashboard with the adoption metric of the
[idea brief](../docs/idea-brief.md): games started, completion rate and median length, for each mode, alone and with friends, the
completion rate for both modes together too.
The game itself does not need this. It takes Docker with Compose 2.23.1 or newer.

```sh
# from the root of the repository, beside a game started with `pnpm start` or `pnpm start:node`
docker compose -f monitoring/compose.yaml up -d
```

The dashboard is at <http://localhost:3030>, Prometheus at <http://localhost:9090>; only this machine reaches them.

| Variable | Default | What it is |
| --- | --- | --- |
| `GAME_HOST` | `host.docker.internal:8787` | the game, host and port. A game started with another `PORT` needs that port here |
| `GAME_SCHEME` | `http` | `https` for a published game |
| `GRAFANA_PORT`, `PROMETHEUS_PORT` | `3030`, `9090` | the ports on this machine |

A published game:

```sh
GAME_SCHEME=https GAME_HOST=game.example.workers.dev docker compose -f monitoring/compose.yaml up -d
```

`docker compose -f monitoring/compose.yaml down` stops it; with `-v` it also forgets what was collected. The numbers of the games
themselves are kept by the game, so nothing but the history of the curves is lost.

The first values come within two minutes. The completion rate stays empty until a game is an hour old, the median length until one is
finished. When a panel is empty, look at <http://localhost:9090/targets>: it says whether the game answers.
