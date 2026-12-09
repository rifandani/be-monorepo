---
status: accepted
---

# CORS and CSRF stay separate layers

`cors.ts` and `csrf.ts` in `apps/effect/src/server/` stay two modules and two layers. They share only the Allowed Origin, which is in `origin.ts`. Both are small and both read `APP_URL`, so a merge into "one Origin Policy module" looks correct. An architecture review proposed it. We moved the shared rule to `origin.ts` instead.

## Why they stay apart

- **They have different positions in the chain.** The order in `CHAIN` (`src/app/chain.ts`) is the nesting order, and other middleware is between the two. A CORS preflight answers before `timing` runs. A CSRF 403 comes from inside the middleware around it and carries their headers. One layer cannot have two positions.
- **Tests check those positions.** `tests/nesting.test.ts` has one row for each response that never gets to the router. The CORS preflight row and the CSRF 403 row are different because of the positions.
- **A merge concentrates nothing.** One file would hold two unrelated blocks that share one string. The shared rule (use `url.origin`, not `url.toString()`) is now one statement in `origin.ts` with a test.
- **They answer different questions.** CORS tells a browser who can read a response. CSRF decides whose state-changing request the app accepts. They read the same origin, but that is not one policy.

## Consequences

- Each policy keeps its own `Layer.unwrap`. Three lines in each file are the cost of two layers.
- A review that proposes a merge must read `tests/nesting.test.ts` first. If one layer can satisfy that table, open this decision again.
