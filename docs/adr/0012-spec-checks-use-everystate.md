---
status: accepted
---

# Spec Checks use everystate

> Recorded on 2026-12-09, because no check covered each order of concurrent calls through the Circuit Breaker. Builds on [ADR-0009](./0009-resilience-policy.md#circuit-breakers-for-slow-dependencies) (the Circuit Breaker), [ADR-0005](./0005-property-based-tests.md) (property tests) and [ADR-0001](./0001-unit-tests-are-pure-module-logic-and-api-routes-only.md) (unit tests). Revises none of them. The same decision is in ADR-0019 of `fe-monorepo`.

The property tests of the Circuit Breaker generate histories of calls, results and waits. But they end the calls only in the order in which the calls started, and they find a bad order only if the engine makes it. ADR-0009 has rules that depend on the order of concurrent calls: "not more than one Probe Call is in flight", and "a late result of a call never changes the count of a new Closed period, because the cooldown is longer than `OUTBOUND_TIMEOUT`". A model checker makes each order of steps up to fixed bounds. Thus we add a small TLA+ model of the design, which `everystate` checks on each pull request.

A Spec Check verifies the design, not the code. A pass tells that the model keeps its promises at the stated bounds. The Conformance Check (below) tells that the code takes only the steps that the model allows, for the runs that the property test makes.

## Vocabulary

These terms are only for this ADR and [`docs/spec-checks.md`](../spec-checks.md). They are not in a `GLOSSARY.md`.

**Design Spec**: The TLA+ `.tla` and `.cfg` pair that describes a design. _Avoid_: model, TLA model

**Spec Check**: One everystate run on a Design Spec, at stated bounds. _Avoid_: model check

**Conformance Check**: A `conform()` call of everystate that checks a trace of one run of the real code against a Design Spec. _Avoid_: trace validation

**Broken Config**: A `.cfg` that turns off one guard of a Design Spec, on which the Spec Check must fail. _Avoid_: mutant, negative spec

## Decisions

- **The Design Spec is beside the code.** `apps/effect/src/server/CircuitBreaker.tla` and `CircuitBreaker.cfg` are next to `breaker.ts`. Each action has a comment that names the function that it stands for.
- **Each Design Spec has Broken Configs.** A Broken Config is `<Name>.<mutation>.broken.cfg`. It changes one constant to turn off one guard. Its `\* expect: <property>` line names the property that must fail: an invariant name, or `liveness` or `deadlock`. A check that never failed proves nothing.
- **One runner for all Design Specs.** `bun run check:spec` (`scripts/spec/check-spec.ts`) finds each `*.tla` that git knows (it skips hidden folders, `repos/` and `node_modules/`). It runs `<Name>.cfg` and expects `"status":"ok"`. It runs each `<Name>.*.broken.cfg` and expects a violation of the property that the config names. It exits 1 in these cases: any other result, a `.tla` with no `.cfg`, and a Broken Config with no `.tla`. A new Design Spec needs no change to the runner. It does not run `<Name>.conform.cfg`.
- **It is a PR gate.** The `spec` job in `ci.yml` runs `bun run check:spec` on each pull request. Budget: less than 60 s for the whole run. If a Design Spec goes over the budget, make its bounds smaller and write the new bounds here. Do not make the check advisory.
- **everystate is pinned.** `everystate` is an exact root `devDependency`, so the CLI and the WASM `conform()` have one version. The `formal-verification` skill (installed with `npx skills add mattzcarey/everystate`) tells an agent how to write a Design Spec.

## The Circuit Breaker Design Spec

### Steps

Each Worker is one fiber that calls `breaker.protect(withOutboundTimeout(...))` again and again. Time is in ticks.

| Action | Stands for |
| --- | --- |
| `Admit(w)` | `protect`: `Clock.currentTimeMillis`, then `Ref.modify(state, admit)` gives a `call` or a `probe` ticket. A rejected call (`CircuitOpen`) changes no state, so it is not a step. |
| `Finish(w, o)` | `Effect.onExit` runs `release(ticket, outcomeOf(exit))`, which calls `settle`. `o` is `success`, `refusal`, `fault` or `interrupted`. The timeout of `withOutboundTimeout` is `OutcomeUnknown`: a `fault`. |
| `Tick` | The clock moves one tick. With `Bounded`, it cannot move past the `Timeout` of a call in flight: `withOutboundTimeout` ends the call first. |
| `ReadState(w)`, `WriteState(w)` | Only with `AtomicAdmit = FALSE`: a `Ref.get` and a later `Ref.set` in place of the one `Ref.modify`. |

The ghost variables `period`, `admittedIn` and `lateResult` count the Closed periods and record a late result. The code does not have them.

### Properties

1. **`AtMostOneProbe`** (invariant): not more than one Probe Call is in flight.
2. **`HalfOpenHasProbe`** (invariant): the breaker is Half-open only while its Probe Call is in flight.
3. **`CountBelowThreshold`** (invariant): in Closed, the count of consecutive faults stays below the threshold.
4. **`NoLateResultInNewPeriod`** (invariant): the result of a call that was admitted in one Closed period never settles while the breaker is Closed in a later period. This is the cooldown rule of ADR-0009.
5. **`HalfOpenEnds`** (liveness): the breaker does not stay Half-open. The fairness: each call ends (the dependency answers, the timeout or an interrupt stops it). People get no fairness.

### Bounds

| Bound | Value | Where |
| --- | --- | --- |
| Workers | 3 (`{w1, w2, w3}`) | `Workers` in the `.cfg` |
| Threshold | 2 | `Threshold` |
| Outbound timeout | 2 ticks | `Timeout` |
| Cooldown | 3 ticks (longer than the timeout, as in `BREAKER_POLICY`) | `Cooldown` |
| Time | 6 ticks | `MaxTime` |

At these bounds the Spec Check finds 24 952 distinct states, at depth 25, in less than 1 s. The four configs together take less than 1 s.

### Broken Configs

| Config | Guard turned off | Must fail on |
| --- | --- | --- |
| `CircuitBreaker.short-cooldown.broken.cfg` | `Cooldown = Timeout` | `NoLateResultInNewPeriod`: a call of w2 starts, w1 trips the breaker, the cooldown ends at the same tick as the timeout of w2, the Probe Call of w1 closes the breaker, then w2 settles in the new period |
| `CircuitBreaker.no-timeout.broken.cfg` | `Bounded = FALSE`: a call outside `withOutboundTimeout` | `NoLateResultInNewPeriod`: the same story, but the call of w2 waits for longer than the cooldown |
| `CircuitBreaker.racy-admit.broken.cfg` | `AtomicAdmit = FALSE`: `Ref.get` then `Ref.set` | `AtMostOneProbe`: after the cooldown, w1 and w2 both read Open, and both write Half-open with a `probe` ticket |

### What the spec leaves out

- The values of time in milliseconds. A tick stands for any amount of time. The rule `cooldownMillis > OUTBOUND_TIMEOUT` stays as a test in `breaker.test.ts` ("the breaker policy").
- The work in the call, the error types, `CircuitOpen` and its `Retry-After`, the log lines and the readiness check.
- **The clock read and the admit are one step.** In the code, `Clock.currentTimeMillis` comes before `Ref.modify`, so `admit` can use a time that is a little old. An old time can only reject a call that could be the Probe Call. It cannot admit one more call, because only Open reads the time.
- **A call that runs without `withOutboundTimeout`.** ADR-0009 tells that the cooldown rule holds only for a call in `withOutboundTimeout`. The `no-timeout` Broken Config shows what goes wrong without it.
- More than one instance of the app. The state of a breaker is local to the process.

## The Conformance Check

A Spec Check tells that the model keeps its promises. A **Conformance Check** tells that the real code takes only steps that the model allows.

- **In the property test.** The property test "the breaker against CircuitBreaker.tla" in `breaker.test.ts` generates runs of 30 to 60 steps: `Start` (the first idle worker calls), `End` (one of the busy workers gets an outcome) and `Tick`. It sends each step to the real `admit` and `settle` of `breaker.ts`. Before a `Tick`, it ends each call whose time is up with a `fault`, as `withOutboundTimeout` does. At the end of the run, it calls `conform()` (WASM) on the trace. A result other than `conforms` fails the run. Then the engine shrinks the run, and the test prints the shortest counterexample, the mismatch and its Replay line (ADR-0005).
- **One observation for each spec step, with its action.** Each step of the test is exactly one action of the spec, so the trace names the action and its arguments (`Admit` with `w`, `Finish` with `w` and `o`, `Tick`), and `conform()` runs with `hidden: 0` and no `stutter`. The state has `mode`, `failures`, `until` (only when Open), `now`, `worker` and `start` of the busy workers. The spec finds the ghost variables.
  - With state only, the check did not see a wrong outcome: an interrupted Probe Call that closes the breaker gives the same state as a successful one.
  - In fe-monorepo (ADR-0019) the trace has no action names, because one Model event there is up to 4 spec steps, and the SUT Adapter had to choose them. Here the test does not choose: each step maps to one action.
- **The conformance config.** `CircuitBreaker.conform.cfg` has the constants of `CircuitBreaker.cfg`, `MaxTime = 1000` and no temporal property (a run is finite). The invariants stay, so `conform()` also checks `NoLateResultInNewPeriod` on each real run. The test reads `Threshold`, `Cooldown` and `Timeout` from this file, so the test policy and the spec cannot drift. If a run gets to `MaxTime`, the test stops with an error that tells you to make `MaxTime` larger.
- **Each step acts.** `Start` and `End` pick a worker that can act. With a free worker id in each step, only 1 run in 1 000 got to a Probe Call. Now about half of the runs do.
- **The Example Test.** The same `describe` has an Example Test that gives a hand-written bad trace to the same helper: two workers are the Probe Call at the same time. The result must be `mismatch`.
- **Cost.** 100 runs (the CI budget) take about 0.4 s; 1 000 runs take about 2.6 s. Each `conform()` call makes a new WASM instance (about 10 ms on Node).
- **Mutations it kills.** On 2026-12-09, at 100 runs, each of these changes to `breaker.ts` failed the check: an interrupted Probe Call closes the breaker; a refusal counts as a fault; the breaker opens one fault late; Half-open admits other calls.

A pass covers the runs that the engine made. It is a test, not a proof. It checks the pure core (`admit`, `settle`). The `Ref.modify` and `Effect.onExit` of `makeBreaker` are covered by the `racy-admit` Broken Config and the example tests of `makeBreaker`, not by the Conformance Check.

## Considered Options

- **TLC or Apalache, not everystate**: rejected. TLC needs Java on each developer machine and in CI; Apalache needs Java and an SMT solver. everystate is one npm package, has TLC's input, output and exit codes, and gives a JSON result that the runner reads. If we need TLAPS proofs or a model that is too large for everystate, we can run TLC on the same files.
- **Design Specs in `docs/`, not beside the code**: rejected. A person who changes `breaker.ts` must see the Design Spec in the same folder.
- **Admission Control first**: rejected for now. A `Semaphore` with `withPermitsIfAvailable(1)` already makes it hard to break, and it has fewer orders of steps that matter.
- **Run the Conformance Check on `makeBreaker` with forked fibers and `TestClock`**: rejected for now. From outside, the wrapper shows only the status, not the ticket or the count, so the trace is weaker, and the test is much more code.
- **The Spec Check as an advisory check (like Stryker, ADR-0002)**: rejected. It is fast and deterministic, so it can gate each PR.
- **Trace files and a `check:conform` script**: rejected. fe-monorepo tried them first and removed them (ADR-0019 there): a failing trace was not shrunk and had no Replay line.

## Consequences

- A change to `admit`, `settle`, `release` or `protect` in `breaker.ts`, to `BREAKER_POLICY`, or to `withOutboundTimeout`, needs a look at `CircuitBreaker.tla`. The Design Spec was last compared with the code at commit `e076bf519d` (`main` before this change).
- A change to the variable or action names of `CircuitBreaker.tla` needs the same change in the test "the breaker against CircuitBreaker.tla". A change to the steps that the code takes fails the Conformance Check until the Design Spec or the code is correct again.
- `bun run check:spec` runs the Spec Checks on the developer machine, and `bun run test` runs the Conformance Check. [`docs/spec-checks.md`](../spec-checks.md) tells how to read a counterexample and a conform mismatch, and how to add a Broken Config or a Design Spec.
- The runner has a unit test (`scripts/spec/check-spec-core.test.ts`) in the `scripts` Vitest project.
- Stryker and fallow do not read `.tla` or `.cfg` files.
