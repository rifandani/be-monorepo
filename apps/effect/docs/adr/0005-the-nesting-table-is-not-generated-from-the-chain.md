---
status: accepted
---

# The nesting table is not generated from the chain

`apps/effect/tests/nesting.test.ts` checks what a short-circuited response carries with a hand-written table: one row for each middleware that answers before the router, one column for each header that the chain sets. The table stays hand-written. It does not come from `CHAIN` (`src/app/chain.ts`), and no test reads `CHAIN` to check the order.

When the chain became data, the next step that looks obvious is to generate the table from it. That makes the suite useless.

## Why the table stays hand-written

- **The failure is a disagreement between two independent records.** `CHAIN` declares the order. The table describes the result of that order. A reorder changes one and not the other, and the test fails. If the table comes from `CHAIN`, both change together and each reorder passes.
- **The table is not the order.** It says what a CORS preflight carries, not where `cors` is in the list. Only a request can show the first. To derive it from `CHAIN`, the test would have to repeat the nesting logic of the implementation.

## What is checked about `CHAIN`

`tests/middleware.test.ts` checks that the folded chain registers exactly `CHAIN.length` global middlewares, with an `HttpRouter` whose `addGlobalMiddleware` counts. This is not a tautology: a fold that drops an entry, or a layer that is in the chain two times (`Layer` memoizes it), makes the count different from the declaration.

## Consequences

- A reorder of `CHAIN` needs a matching change to the table. This cost is the point.
- The count check depends on `HttpRouter.make` being exported and the `HttpRouter` service being spreadable. If an Effect update changes this, the test fails to compile. Repair it from the vendored source. Do not delete it.
- A review that proposes to generate the table should add a row to it instead.
