---
description: Security pass over the branch diff, with this project's own rule
---

Read `git diff origin/main...HEAD` and the code it touches. Follow every value that comes from a request or a socket
message to where it ends up: SQL, the page, a log line, a path, a shell command, a response.

Report each real problem with `file:line`, a request that triggers it, and the fix. P0 and P1 are defined in
AGENTS.md. If there is nothing, say so.

## Project rule

INPUT-1 (P1): what comes from a browser is checked before use. An HTTP body matches its schema in `openapi.yaml`, which
forbids unknown fields; a socket message goes through `parseClientMessage`, never a cast of JSON. There are no
accounts, so this check is the only one. Put `INPUT-1` in the finding.
