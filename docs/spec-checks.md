# Spec Checks

A Spec Check runs `everystate` (a TLA+ model checker) on a **Design Spec**: a `.tla` model beside the code, and its `.cfg`. It tries each order of steps up to fixed bounds. Terms and decisions: [ADR-0012](adr/0012-spec-checks-use-everystate.md). How to write a Design Spec: the `formal-verification` skill.

A pass covers the model at its bounds only, not the code. Example: `apps/effect/src/server/CircuitBreaker.tla`.

## Run

```sh
bun run check:spec
```

`<Name>.cfg` must pass. Each `<Name>.<mutation>.broken.cfg` must fail on the property in its `\* expect:` line. CI runs this on each pull request. For the full output of one config:

```sh
cd apps/effect/src/server
npx everystate -config CircuitBreaker.racy-admit.broken.cfg CircuitBreaker.tla
```

## Broken Configs of the Circuit Breaker

| Config | Guard turned off | Must fail on |
| --- | --- | --- |
| `CircuitBreaker.short-cooldown.broken.cfg` | `Cooldown = Timeout`: `makeBreakerPolicy` refuses this policy | `NoLateResultInNewPeriod`: a call of w2 starts, w1 trips the breaker, the cooldown ends at the same tick as the timeout of w2, the Probe Call of w1 closes the breaker, then w2 settles in the new period |
| `CircuitBreaker.no-timeout.broken.cfg` | `Bounded = FALSE`: `protect` does not apply `withOutboundTimeout` | `NoLateResultInNewPeriod`: the same story, but the call of w2 waits for longer than the cooldown |
| `CircuitBreaker.racy-admit.broken.cfg` | `AtomicAdmit = FALSE`: `Ref.get`, then `Ref.set` | `AtMostOneProbe`: after the cooldown, w1 and w2 both read Open, and both write Half-open with a `probe` ticket |

## Read a counterexample

Tell the trace as a short story in the words of the code. `short-cooldown` (Cooldown = Timeout = 2):

```
Admit(w2)    w2 starts a call in Closed period 1 (w1 had one fault)
Finish(w1)   the second fault of w1 opens the breaker, until 2
Tick, Tick   now = 2: the cooldown ends, and w2 still waits
Admit(w1)    w1 is the Probe Call
Finish(w1)   success: Closed period 2
Finish(w2)   the late result of w2 settles in period 2: NoLateResultInNewPeriod fails
```

Then compare with the code. If the model allows a step that the code cannot do, fix the model. If the code is wrong, fix it in a separate change that starts with a failing regression test ([ADR-0001](./adr/0001-unit-tests-are-pure-module-logic-and-api-routes-only.md)). Do not weaken the property.

## Add a Broken Config

1. Add a constant to the Design Spec that turns off one guard. Set it to `TRUE` in `<Name>.cfg`.
2. Copy `<Name>.cfg` to `<Name>.<mutation>.broken.cfg`, change the constant, and add `\* expect: <property>` (an invariant, `liveness` or `deadlock`).
3. Run `bun run check:spec`. Make sure that the counterexample shows the failure that the guard prevents.

## Conformance Check

The property test "the breaker against CircuitBreaker.tla" in `breaker.test.ts` sends generated steps to `admit` and `settle`. It keeps one trace line for each spec step, and calls `conform()` with `CircuitBreaker.conform.cfg`. It runs in `bun run test`.

On a mismatch, the test prints the shrunk run, its Replay line, the failing observation, the state `Before` it, and the `Nearest spec steps`:

1. Find the failing line in the trace. Line 1 is the start state.
2. Compare `Before` with `Observed`, and read how the nearest spec steps differ.
3. Run the Replay line to get the same run again.
4. Fix the wrong side: the code (in a separate change), the Design Spec, or the trace in the test. Do not add `hidden` or `stutter`: each test step is exactly one spec step.

An error about `MaxTime` is not a mismatch. Make `MaxTime` in `CircuitBreaker.conform.cfg` larger.

## Add a Design Spec

1. Put `<Name>.tla` and `<Name>.cfg` next to the code. Use the names of the code, and put a comment on each action that names its function.
2. Keep the full `check:spec` run under 60 s.
3. Add at least one Broken Config.
4. If a property test can drive the code one spec step at a time, add `<Name>.conform.cfg` and an Example Test with a bad trace that must not conform.
5. Write the bounds, the properties and what the spec leaves out in an ADR.
