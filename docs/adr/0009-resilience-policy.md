---
status: accepted
---

# Resilience policy

A call to a dependency can fail slowly, fail partially or not answer. If each handler selects its own timeouts and retries, a retry can do one action two times, and a slow dependency can hold all of the server. We decide that both apps follow one resilience policy. Each section below is one rule. A lint rule enforces a rule where it can. Review and tests enforce the others.

## Timeouts bound waiting

A timeout stops the wait. It does not stop the remote action, and it does not prove that the action did not occur. Thus the result of a timeout is **Outcome Unknown**, not "failed". This also applies to a client that gets a 504 from these apps.

- In `apps/effect`, `withOutboundTimeout(operation)` wraps each outbound call. A Circuit Breaker applies it to each call that it protects. On timeout it fails with the tagged error `OutcomeUnknown`, which becomes an Infrastructure Fault, 504 ([ADR-0007](./0007-failures-have-three-classes.md)).
- `OutcomeUnknown` is not a Refusal. After a Refusal the action did not occur. After Outcome Unknown it possibly occurred. Do not put the two in one error type.
- Do not retry a non-idempotent operation after Outcome Unknown without an idempotency key. A retry without a key can charge one order two times. This narrows the "Retry" column of [ADR-0007](./0007-failures-have-three-classes.md).
- There are two timeout values, each in one place: the **inbound timeout** (the server waits for its handler, then answers 504) and the **outbound timeout** (a handler waits for one call). Do not write a timeout value in a handler. The outbound timeout must be shorter than the inbound timeout, or the server stops the request before the handler can see Outcome Unknown. A test checks this order.

## Bounded retries and idempotency

During an incident the dependency is already slow, and each retry adds load. If each layer retries, the attempts multiply: three layers with three attempts send 27 requests for one user action.

- **Each retry has a bound that a reader can see.** The lint rule `anti-slop-effect/bounded-retry` enforces it: `Effect.retry` and `Stream.retry` need `times`, `until` or `while`, or a schedule that stops (`Schedule.recurs`, `Schedule.during`, `Schedule.upTo`). `Schedule.forever` is an error in source files. A `ky` `retry` option must set `limit`. The rule follows a policy `const` in the same file, not an import. For an imported policy, add `times` at the call site.

### One retry owner for each call path

Only one layer of a call path retries: the **Retry Owner** ([glossary](../../apps/effect/GLOSSARY.md)). It is the layer nearest to the dependency that knows if the operation is idempotent, usually the outbound client. When a library retries by default (`ky`), it is the Retry Owner, or its `retry` is `0`. Any other retry is a review finding.

### Retry of a write needs an idempotency key

- `GET` and `HEAD` are safe to retry.
- A `POST`, `PUT` or `PATCH` route that a client can retry accepts an `Idempotency-Key` header. The server records the key with the first result and returns that result again for the same key. A different body with the same key gets 422. (A handler can break the idempotency of `PUT`.)
- An outbound write that is retried sends a key. If the dependency cannot accept a key, do not retry the write.

At this time no route accepts a key and no app retries a write. Add the key before a client retries a write route.

## Concurrent work has an owner and a bound

Work with no bound starts one fiber or promise for each input, and can use all connections or memory. Work with no owner is worse: its failures are lost and it continues after the request ends.

- `concurrency: "unbounded"` is an error. Use a named constant.
- In `src/`, `Effect.forkDetach`, `Effect.forkDaemon` and `Effect.runFork` are errors, except in the entry points of `src/app/`. Use `Effect.forkChild`, `Effect.forkScoped` or `Effect.forkIn` with a layer scope.
- The lint rule `anti-slop-effect/bounded-owned-concurrency` enforces the two rules above. In `apps/hono`, `typescript/no-floating-promises` makes sure that each promise has `await`, `return` or `void`.

## Admission control, bulkheads and backpressure

A server with no limit accepts each request. Under a spike all requests share the CPU and memory, so all become slow, clients time out and retry, and the load increases. We decide that each app limits the requests in flight, and **sheds** a request when it is full: a fast `503` with `Retry-After: 1`. The requests that the app accepts keep their usual latency.

- A request takes a slot when it arrives and gives it back when its handler ends, also after a failure or an interrupt. There is no queue: when no slot is free, the handler does not run. `Retry-After` is the backpressure, and the retry rules above apply to it.
- The admission middleware runs before the expensive work (authentication, the handler), and after the middleware that adds the request id, the security headers and CORS.
- The probes have a **Bulkhead**: their own slots. An app that is full but healthy still answers its probes, so the orchestrator does not stop it.
- The limits (`MAX_IN_FLIGHT_REQUESTS`, default 256, and `MAX_IN_FLIGHT_PROBES`, default 8) come from config. Each is an integer that is more than 0, and the branded type `Capacity` keeps this after the parse ([ADR-0010](./0010-refined-values-carry-a-brand.md)).
- In `apps/hono`, admission is outside `hono/timeout`. When the timeout answers 504 the slot comes back, but the handler can continue for a short time. In `apps/effect`, the interrupt stops the handler and gives back the permit.

## Circuit breakers for slow dependencies

When a dependency is down or slow, each call waits for the outbound timeout, holds a slot, and adds load to the dependency. A timeout bounds one call, but not the next one. We decide that each outbound dependency has one circuit breaker, shared by all calls to it. When the breaker is Open, a call fails immediately and is not sent.

| State | What the breaker does | Next state |
| --- | --- | --- |
| **Closed** | Sends each call and counts consecutive faults | Open, when the count gets to the threshold |
| **Open** | Sends no call. Each call fails with `CircuitOpen` | Half-open, when the cooldown ends: the next call is the **Probe Call** |
| **Half-open** | Sends only the Probe Call. Each other call fails with `CircuitOpen` | Closed when the Probe Call succeeds or is a Refusal. Open again when it is a fault. Open with the cooldown already ended when it is interrupted |

```mermaid
stateDiagram-v2
    state "Half-open" as HalfOpen
    [*] --> Closed
    Closed --> Closed: success or Refusal (count = 0), fault below the threshold (count + 1)
    Closed --> Open: fault, and the count gets to the threshold
    Open --> Open: call before the cooldown ends (CircuitOpen)
    Open --> HalfOpen: first call after the cooldown (Probe Call)
    HalfOpen --> HalfOpen: other call (CircuitOpen)
    HalfOpen --> Closed: Probe Call succeeds or is a Refusal
    HalfOpen --> Open: Probe Call is a fault (new cooldown) or is interrupted (cooldown already ended)
```

- **A fault** is each failure that is not a Refusal: `OutcomeUnknown`, a Defect, a 5xx status, or an error with no status. A Refusal shows that the dependency answered, so it resets the count.
- **An interrupt** is not a result and is not counted.
- The count is of consecutive faults, not a rate in a time window.
- While Open or Half-open, the breaker ignores a **Late Result**. The breaker does not record when a call started, so a Late Result after the breaker closed again would change the new count. The cooldown rule below prevents this, but only for a call that ends at the outbound timeout.
- The state is local to the process.
- **The API enforces the nesting rule.** `protect(operation, call)` applies `withOutboundTimeout(operation)` inside the breaker, so a timeout is a fault and a caller cannot forget it. Do not add a second outbound timeout to the call.
- The timeout interrupts the call and waits for the interrupt to end. A call that cannot be interrupted (`Effect.uninterruptible`, or a slow finalizer) continues after the timeout, and its Late Result can get into a new Closed period. The API cannot prevent this. Such a call in `protect` is a review finding.
- Put the retry outside the breaker. A retry of `CircuitOpen` before `retryAfterSeconds` is a review finding.

### The policy

`BREAKER_POLICY` in `apps/effect/src/server/breaker.ts` is the default policy. `BreakerPolicy` is a branded type ([ADR-0010](./0010-refined-values-carry-a-brand.md)), and only `makeBreakerPolicy` makes one. It throws when a value breaks one of the two rules, so an unsafe policy fails before the first call:

- **Threshold** (default 5): more than 1, so that one fault does not open the breaker.
- **Cooldown** (default 30 s): longer than `OUTBOUND_TIMEOUT`, so that no call of the last Closed period can still wait when the Probe Call starts.

The two fields also carry a brand. Without it, `{ ...BREAKER_POLICY, threshold: 1 }` keeps the brand of the policy and compiles. The transition functions (`admit`, `settle`) are pure and take plain `PolicyValues`, because the Conformance Check uses small tick values.

`CircuitOpen` gives `503` with `Retry-After` set to the seconds until the cooldown ends (at least 1): an Infrastructure Fault.

### Readiness

Each breaker has a readiness check, `circuit:<dependency>`, that fails only while it is Open. In Half-open it passes, so that traffic comes back and sends the Probe Call. Give the check to the readiness probe only for a dependency that each route needs. An open breaker of a dependency that only some routes need must not remove the instance from the load balancer.

The order rules (one Probe Call, no Late Result in a new Closed period) are checked by a Design Spec ([ADR-0012](./0012-spec-checks-use-everystate.md)).

## Golden signals: saturation and failed work

Latency goes up only when the server is already full, and a fast `503` can make the average latency go down. We decide that both apps measure the four golden signals, with failed work by its kind.

| Signal | Metric |
| --- | --- |
| Latency and traffic | `http.server.request.duration` (histogram, seconds) |
| Errors | `http.server.failed_requests` (counter, `error.type`) |
| Saturation | `http.server.active_requests` (up-down counter) and `http.server.admission.rejections` (counter, `bulkhead`) |

- Use the OpenTelemetry names where they exist. Do not add a second metric for one signal. Add an attribute.
- Failed work is a status of 500 or more. `error.type` is `timeout` (504), `rejected` (503), `upstream` (502) or `defect` (each other 5xx). A Refusal is not failed work.
- There is no queue, so there is no queue depth metric. The rejections counter shows the work that a queue would hold.
- The metrics middleware is outside admission, the timeout and the error handler, so it sees the final status of each response.

## Retention of data that accumulates

In a steady state, the daily work of the server must not change. A store that only grows gets slow queries and a full disk. We decide that each store that accumulates data has a retention, and a job deletes the data that is older.

- `RETENTION` in `apps/hono/src/server/retention.ts` has one entry for each table of the schema: `"keep"` or an expiry. A guard test fails when a table has no entry. Use `"keep"` only for a table that grows with the business (users, accounts), not with time or traffic.
- Better Auth deletes expired `session`, `verification` and `rate_limit` rows only when it reads them. Rows that nobody reads again stay, so the job deletes them.
- **The delete is idempotent**, so two runs at the same time or a run after a failure do no damage, and a retry needs no key.
- **Each run has a bound**: batches of 1000 rows, not more than 100 batches for each table. A table that stays at `drained: false` for many runs grows faster than the job deletes. Make the interval shorter.
- **A failure stops the run.** The job does not retry. The next scheduled run continues.
- An external scheduler runs `bun hono db:purge` each hour. The app does not run it, because then each instance would run it.

## References

- [Timeouts bound waiting](https://ratstack.sh/lore/timeouts-bound-waiting)
- [Retry needs idempotency](https://ratstack.sh/lore/retry-needs-idempotency)
- [Retry load needs a budget](https://ratstack.sh/lore/retry-load-needs-a-budget)
- [Concurrent work needs an owner](https://ratstack.sh/lore/concurrent-work-needs-an-owner)
- [Admission controls new work](https://ratstack.sh/lore/admission-controls-new-work)
- [Bulkheads isolate capacity](https://ratstack.sh/lore/bulkheads-isolate-capacity)
- [Backpressure reaches the producer](https://ratstack.sh/lore/backpressure-reaches-the-producer)
- [Every task needs an owner](https://ratstack.sh/lore/every-task-needs-an-owner)
- [Circuit breakers have state](https://ratstack.sh/lore/circuit-breakers-have-state)
- [Golden signals expose overload](https://ratstack.sh/lore/golden-signals-expose-overload)
- [Steady state recycles resources](https://ratstack.sh/lore/steady-state-recycles-resources)
- [Cleanup can be an idempotent postcondition](https://ratstack.sh/lore/cleanup-can-be-an-idempotent-postcondition)
