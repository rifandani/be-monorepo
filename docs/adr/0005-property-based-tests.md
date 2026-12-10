---
status: accepted
---

# Property-based tests: one engine per app, one budget, one replay line

Example tests document behaviour. Property tests look for the inputs that nobody wrote. We add a property only where a rule says "always" or "never". Properties go after the example tests in the same file and do not replace them.

## One engine per app

- `apps/hono`, `tools/lint` and `scripts` use `fast-check` directly in a Vitest `it` (`await fc.assert(fc.asyncProperty(...))`, or `fc.assert(fc.property(...))` with no `await`).
- `apps/effect` uses the Effect `Arbitrary` engine through `it.prop` and `it.effect.prop` of `@effect/vitest`, so that Effect code runs in the test fiber with `TestClock` and layers.

## One budget and one Replay Line

`vitest.property.ts` reads `PBT_NUM_RUNS` and `PBT_SEED`, and each project gives them to its engine. A value in the environment always wins.

| Where | Runs per property | Seed |
| --- | --- | --- |
| Local and agent runs | 25 | random for each worker |
| CI | 100 | random for each worker |
| Stryker | 25 | fixed |

Each failed property prints a **Replay Line** ([`docs/GLOSSARY.md`](../GLOSSARY.md)) with the seed, the run count and the test. The run count is in the line because a seed gives the same inputs only for the same number of runs. The line is correct for both engines.

## Model tests for flows with state

When the result of an action depends on the actions before it (sign up, sign in, rate limit, sign out), a property of one function cannot see the rule. Write a model test: a plain model of the state, commands with a `check` and a `run`, and invariants that must be true after each command. Use `fc.commands` and `fc.asyncModelRun` in one `fc.assert`. It uses the same budget and Replay Line.

- Give each command a `toString` that shows its inputs. The counterexample is the shortest command sequence that fails.
- Use `fc.commands(..., { size: "+1" })` when a failure needs many commands. With the default size, a mutant that changed a limit from 3 to 4 survived.
- Add the edge values to time generators: `fc.oneof(fc.nat(...), fc.constantFrom(window - 1, window))`.
- Fake only `Date` (`vi.useFakeTimers({ toFake: ["Date"] })`), so that promises and timers continue to operate.
- Include failure and restart commands. While a dependency fails, each request fails and the model does not change. After a restart, the stored data is the same. Check the invariants after each command, not in the next command.

`apps/hono/tests/auth-flow.test.ts` is the first model test. It runs Better Auth with the production options, but with a `memoryAdapter`, because CI has no Postgres ([ADR-0001](./0001-unit-tests-are-pure-module-logic-and-api-routes-only.md)). Thus it calls `auth.handler` directly, not `app.request`. This is an exception to the [ADR-0001](./0001-unit-tests-are-pure-module-logic-and-api-routes-only.md) rule for `apps/*/tests`. When CI gets a database, the test can use Postgres with the same model and commands.

## Considered options

- **`@fast-check/vitest` (`it.prop`).** Rejected. The Vitest lint plugin finds test blocks only from the `vitest` import, so `no-standalone-expect` fails on each test.
- **fast-check in `apps/effect`.** Rejected. It would replace the `@effect/vitest` tests or run Effect code through `Effect.runPromise`. The shared budget and Replay Line make the cost of two engines small.
- **A fixed seed in CI.** Rejected. CI would never try a new input. The example tests keep the coverage gate stable.
- **A random seed under Stryker.** Rejected. A mutant could survive one run and be killed in the next, so two reports could not be compared ([ADR-0002](./0002-mutation-testing-is-advisory.md)).
- **A time budget (`interruptAfterTimeLimit`).** Rejected. The number of runs would depend on the speed of the machine.
- **A lint rule that requires model tests.** Rejected. No rule can see which flows depend on the order of actions. Review applies this guidance.
