---
status: accepted
---

# Spec Checks use everystate

Some rules of the Circuit Breaker ([ADR-0009](./0009-resilience-policy.md#circuit-breakers-for-slow-dependencies)) depend on the order of concurrent calls: "not more than one Probe Call is in flight", and "a Late Result never changes the count of a new Closed period". The property tests end calls only in the order in which they started, and find a bad order only if the engine makes it. A model checker tries each order of steps up to fixed bounds. Thus we add a small TLA+ model of the design, and `everystate` checks it on each pull request.

**Design Spec**, **Spec Check**, **Conformance Check** and **Broken Config** are defined in [`docs/GLOSSARY.md`](../GLOSSARY.md). A Spec Check verifies the design at its bounds. A Conformance Check verifies that the code takes only steps that the design allows, for the runs that a property test makes. Neither is a proof of the code.

## Decisions

- **The Design Spec is beside the code** (`apps/effect/src/server/CircuitBreaker.tla` next to `breaker.ts`). A person who changes the code must see it. Each action names the function that it stands for.
- **Each Design Spec has Broken Configs.** Each one turns off one guard and names the property that must fail. A check that never failed proves nothing.
- **One runner for all Design Specs.** `bun run check:spec` finds each `*.tla` that git knows and needs no change for a new spec.
- **It is a PR gate**, with a budget of 60 s for the whole run. It is fast and deterministic, so it does not need to be advisory like Stryker ([ADR-0002](./0002-mutation-testing-is-advisory.md)). If a spec goes over the budget, make its bounds smaller and record them here.
- **everystate is pinned** as an exact root devDependency, so the CLI and the WASM `conform()` have one version.

## The Circuit Breaker Design Spec

The spec checks `AtMostOneProbe`, `HalfOpenHasProbe`, `CountBelowThreshold`, `NoLateResultInNewPeriod` (the cooldown rule) and the liveness property `HalfOpenEnds`.

### Bounds

3 workers, threshold 2, timeout 2 ticks, cooldown 3 ticks (longer than the timeout, as in `BREAKER_POLICY`), time 6 ticks. At these bounds the check finds 24 952 distinct states, at depth 25. The full run, with the three Broken Configs, takes less than 2 s.

The Broken Configs turn off three guards: a cooldown equal to the timeout, a call outside `withOutboundTimeout`, and an admit that is a `Ref.get` then a `Ref.set` in place of one `Ref.modify`. The API of `breaker.ts` now prevents the first two. Their configs stay, because they show why the guards exist. [`docs/spec-checks.md`](../spec-checks.md#broken-configs-of-the-circuit-breaker) gives the failure that each one must show.

### What the spec leaves out

- Time in milliseconds. A tick is any amount of time. `makeBreakerPolicy` enforces the rule `cooldownMillis > OUTBOUND_TIMEOUT`.
- The work in the call, the error types, `Retry-After`, the logs and the readiness check.
- A call that cannot be interrupted. The spec ends each call at the timeout.
- The gap between the clock read and `Ref.modify`. An old time can only reject a call that could be the Probe Call. It cannot admit one more call.
- More than one instance. The breaker state is local to the process.

## The Conformance Check

The property test "the breaker against CircuitBreaker.tla" in `breaker.test.ts` sends generated steps to the real `admit` and `settle`, then calls `conform()` on the trace. A mismatch fails the run, so the engine shrinks it and prints a Replay Line ([ADR-0005](./0005-property-based-tests.md)).

- **Each test step is one spec action, and the trace names it.** With state only, the check did not see an interrupted Probe Call that closes the breaker, because the state is the same as after a success.
- **The test reads the constants from `CircuitBreaker.conform.cfg`**, so the test policy and the spec cannot drift.
- **Each step picks a worker that can act.** With a free worker id, only 1 run in 1000 got to a Probe Call.
- It checks the pure core. The `Ref.modify` and `Effect.onExit` of `makeBreaker` are covered by the racy-admit Broken Config and the example tests.

## Considered options

- **TLC or Apalache.** Rejected: both need Java, and Apalache also needs an SMT solver. everystate is one npm package with the same input and exit codes as TLC, so we can run TLC on the same files if we need it.
- **Design Specs in `docs/`.** Rejected: a person who changes `breaker.ts` must see the spec in the same folder.
- **Admission Control first.** Rejected for now: a `Semaphore` with `withPermitsIfAvailable(1)` is hard to break, and it has fewer orders that matter.
- **A Conformance Check on `makeBreaker` with forked fibers.** Rejected for now: from outside, the wrapper shows only the status, not the ticket or the count.
- **Trace files and a `check:conform` script.** Rejected: fe-monorepo tried them first, and a failing trace was not shrunk and had no Replay Line.

## Consequences

- A change to `admit`, `settle`, `release` or `protect`, to `makeBreakerPolicy` or to `withOutboundTimeout` needs a look at `CircuitBreaker.tla`. A change to the action names of the spec needs the same change in the test.
- Stryker and fallow do not read `.tla` or `.cfg` files.
- [`docs/spec-checks.md`](../spec-checks.md) tells how to read a counterexample and how to add a Design Spec.
