---
status: accepted
---

# Failures have three classes

If a handler returns success for each failure, or gives all failures one status, the caller cannot tell which repair is necessary. We decide that both apps keep three failure classes separate, from the place of the failure to the response.

| Class | Cause | Status | Log level | Retry |
| --- | --- | --- | --- | --- |
| Refusal | The request is not correct: invalid input, no access, an unknown route | 400–499 | `info` | Not without a change |
| Infrastructure Fault | A dependency failed, timed out or is not ready | 502, 503, 504 | `warn` | Yes, if the operation is idempotent ([ADR-0009](./0009-resilience-policy.md)) |
| Defect | A bug: an unexpected throw, `Effect.die` | 500 | `error` | No. Fix the code |

The status selects the class. Each other status is a Defect. A Refusal is `info` because the client must change the request. An Infrastructure Fault is `warn` because an operator can repair it without a code change.

## The response body

- **Refusal**: `message`, and when known, `location` (the part of the request that is wrong), `rejected` (only a value that is safe to show: never a password, a key, a token or personal data), `fix` (what to change), and in `apps/hono`, `docs` ([ADR-0008](./0008-agent-facing-responses-link-to-the-next-step.md)).
- **Infrastructure Fault**: only `message`, the reason phrase of the status. No upstream body.
- **Defect**: only `message: "Internal Server Error"`. Never the defect message or the stack.

When code makes its own response (an Effect `HttpServerResponse`, a Hono `HTTPException`, an evlog `createError`), the error handler keeps that body and uses its status to select the log level. An evlog error is written for the client, so its fields are safe to show, also with 500.

In `apps/hono`, an upstream `HTTPError` of ky is a 502, not a Refusal: the upstream refusal is not the mistake of the client. The evlog middleware sets the level to `error` for each handled error, so `onError` sets the level of the class with `log.setLevel()`.

## Each Defect reaches telemetry

A request Defect goes on the wide event of the request. Each other Defect goes through `reportDefect(name, cause, details?)`. Each app has one: `apps/effect/src/shared/defect.ts` and `apps/hono/src/server/observability/defect.ts`. It drops an Expected Failure and sends the Defect at `error` level. These Defects use it:

- A Defect on a route with no wide event, for example a Probe.
- A readiness check that dies. A readiness check that fails is an Infrastructure Fault, logged at `warn`.
- A Defect that stops the server, an uncaught exception and an unhandled rejection. The app reports it, flushes the telemetry, and then stops with exit code 1.
- A failure of the `apps/hono` purge job.

Code in `apps/*/src` and `packages/*/src` does not call `console`. The lint rule `no-console` stops it. Use the logger.

## Where a failure can become a success

The lint rule `anti-slop-effect/no-defect-swallowing` stops code that turns a failure into a success (`Effect.catch`, `Effect.ignore`, `Effect.orElseSucceed` and similar). Recover from a named error with `Effect.catchTag`, or fail again after you log. Only a reporting boundary can turn a failure into a success, because its result reports the failure. The `allow` option in `oxlint.config.ts` names these files. Test files are not checked.

## References

- [Errors are part of the interface](https://ratstack.sh/lore/errors-are-part-of-the-interface)
- [Failures keep their meaning](https://ratstack.sh/lore/failures-keep-their-meaning)
- [Handle expected failures without hiding defects](https://ratstack.sh/lore/error-model)
