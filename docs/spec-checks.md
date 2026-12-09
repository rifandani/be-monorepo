# Spec Checks

A Spec Check runs `everystate` (a TLA+ model checker) on a **Design Spec** (a `.tla` model of a design and its `.cfg`). It tries each order of steps up to fixed bounds and prints the shortest order that breaks a property. See [ADR-0012](adr/0012-spec-checks-use-everystate.md) for the terms and decisions, and the `formal-verification` skill for how to write a Design Spec.

Example: `apps/effect/src/server/CircuitBreaker.tla`.

**A pass covers the model at its bounds only.** It does not prove that the code agrees with the model. The Conformance Check (below) checks a part of that.

## Run

```sh
bun run check:spec
```

For each `<Name>.tla`, `<Name>.cfg` must pass and each `<Name>.<mutation>.broken.cfg` must fail on the property that it names. CI runs this on each pull request.

To see the full output of one config:

```sh
cd apps/effect/src/server
npx everystate -config CircuitBreaker.racy-admit.broken.cfg CircuitBreaker.tla
```

## Read a counterexample

Tell the states as a short story in the words of the code. For the `short-cooldown` Broken Config (Threshold 2, Timeout 2, Cooldown 2):

```
Admit(w1)        now = 0  closed, failures 0
Finish(w1)       now = 0  closed, failures 1      (fault)
Admit(w1)        now = 0  closed, failures 1
Admit(w2)        now = 0  closed, failures 1
Finish(w1)       now = 0  open, until 2           (fault)
Tick, Tick       now = 2  open, until 2           (w2 still waits)
Admit(w1)        now = 2  half-open               (w1 is the Probe Call)
Finish(w1)       now = 2  closed, period 2        (success)
Finish(w2)       now = 2  closed, period 2        (late result: NoLateResultInNewPeriod)
```

The call of w2 started in the first Closed period. The cooldown ends at the same tick as the timeout of w2, so the Probe Call closes the breaker before w2 ends. Then the result of w2 goes into the count of the new Closed period. With `Cooldown > Timeout`, w2 ends before the cooldown ends.

Then compare with the code. If the model allows a step that the code cannot do, fix the model. If the code is wrong, do not weaken the property: fix the code in a separate change, and start with a failing regression test (ADR-0001).

## Add a Broken Config

1. In the Design Spec, add a constant that turns off one guard (for example `AtomicAdmit`). Set it to `TRUE` in `<Name>.cfg`.
2. Copy `<Name>.cfg` to `<Name>.<mutation>.broken.cfg` and change the constant.
3. Add `\* expect: <property>` (an invariant name, `liveness` or `deadlock`).
4. Run `bun run check:spec` and make sure that the counterexample shows the failure that the guard prevents.

## Conformance Check

A Spec Check reads only the model. A Conformance Check also reads the code: the property test "the breaker against CircuitBreaker.tla" in `breaker.test.ts` sends generated steps to `admit` and `settle`, keeps a trace with one line for each spec step, and calls `conform()` of everystate on it with `CircuitBreaker.conform.cfg`. It runs in `bun run test`.

### Read a conform mismatch

The test fails with the shrunk counterexample, the Replay line and an error like this:

```
The run does not conform to CircuitBreaker.tla: mismatch at observation 22.
Before: [...]
Observed: {"action":"Admit","params":{"w":"w2"},"state":{...,"worker":{"w1":"probe","w2":"call","w3":"idle"}}}
Nearest spec steps: [{"action":"Tick","differs":[...]}, ...]
Trace (one spec step for each line, the first is the start):
  1: Init {} {...}
  ...
```

1. Find the failing line in the trace. Line 1 is the start state; each other line is one step of the test.
2. Compare `Before` and `Observed`. In the example, w2 gets a `call` ticket while w1 is the Probe Call: Half-open let a second call through.
3. Read `Nearest spec steps`: the steps that the spec allows here, and the variables in which they differ from the code.
4. Run the Replay line to get the same run again.
5. Fix the side that is wrong: the code (in a separate change), the Design Spec, or the trace in the test. Do not add `hidden` or `stutter` to make a run pass: each test step is exactly one spec step.

An error that says that a run got to `MaxTime` is not a mismatch. Make `MaxTime` in `CircuitBreaker.conform.cfg` larger.

## Add a Design Spec

1. Put `<Name>.tla` and `<Name>.cfg` next to the code. Use the names of the code for actions and variables, and add a comment on each action that names its function.
2. Put the bounds in the `.cfg`. Keep the full `check:spec` run under 60 s.
3. Add at least one Broken Config.
4. Add a Conformance Check if a property test can drive the code one spec step at a time: `<Name>.conform.cfg` (`check:spec` does not run it), and an Example Test with a bad trace that must not conform.
5. Write the bounds, the properties and the parts that the spec does not include in an ADR.
