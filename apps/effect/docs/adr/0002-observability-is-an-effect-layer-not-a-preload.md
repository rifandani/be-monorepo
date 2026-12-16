---
status: accepted
---

# Observability is an Effect layer, not a preload

`apps/effect` installs telemetry as layers that the entrypoints provide. It does not preload an SDK as `apps/hono` does.

- **Traces and metrics** go to OTLP through `Otlp.layer` from `effect/observability` ([root ADR-0011](../../../../docs/adr/0011-maple-is-the-telemetry-backend.md)), with no bridge code.
- **Logs are Wide Events from `evlog/effect`** ([glossary](../../GLOSSARY.md)): one record for each request or job. `loggerLayer()` puts each `Effect.log*` call inside a unit onto that unit's Wide Event. A call outside a unit (the startup banner, for example) goes to the OTLP logger of `Otlp.layer`. The evlog OTLP drain sends the Wide Events to the same endpoint, with the trace id in the native OTLP fields.

## Considered options

- **A preload, as in `apps/hono`.** Rejected for now. A preload is necessary only for auto-instrumentation of libraries that hook module loading (`instrumentation-pg` in `apps/hono`). This app has no database and no outbound HTTP client. The layer also flushes and shuts down in a finalizer that `Layer.launch` runs on `SIGINT` and `SIGTERM`. **When this app gets a database or an outbound client, add a preload for the instrumentations only, beside the layer.**
- **Only `Effect.log*` to OTLP, with no evlog.** This was the first decision. We changed it for two reasons. Each failed request gave two or three log records: the router line, the `onError` line and the timeout line. Also, `apps/hono` stays until `apps/effect` has its Wide Events. `evlog/effect` gives one event for each unit, `log.set` for context, and `why`/`fix`/`link` errors. The same thing on native Effect is a second implementation to maintain.
- **Wait until `evlog/effect` is not beta.** Rejected. It blocks the removal of `apps/hono`. We pin the version instead (see below).

## Decisions

- **The tracer needs no wiring.** `HttpEffect.toHandled` applies `HttpMiddleware.tracer` itself. If you also pass it to `serve`, each request gets two server spans.
- **The router's own logger is off.** `HttpRouter.serve` gets `disableLogger: true`. The Wide Event replaces its "Sent HTTP response" line.
- **evlog is pinned to one exact version in both apps.** `evlog/effect` is beta, and a minor release can break it. `/bump-deps` reads the evlog changelog before it changes the version.
- **Only what `apps/hono` has is ported.** Wide Events, sampling, the drain pipeline (batch and retry), the OTLP drain, and the user-agent and request-size enrichers. `parseError` comes with the error-mapping item of README TODO 1. It reads only `createError` errors, and the handlers do not make them. We do not port audit logs (no users yet), vendor drains ([ADR-0011](../../../../docs/adr/0011-maple-is-the-telemetry-backend.md) sends only OTLP), or `evlog map` (it has no Effect adapter).
- **`onError` writes no log record of its own.** It records the cause on the Wide Event and sets the level from the failure class ([ADR-0007](../../../../docs/adr/0007-failures-have-three-classes.md)). Handlers keep Effect tagged errors, not evlog `createError`: the router answers a `createError` with 500. The response body does not change.
- **Probes are metered, not traced or logged.** Three probes at one call each second give about 260k spans and 260k log records each day, all "ok". The Startup and Liveness Probes have no span, and no probe has a Wide Event. For a probe path, the Wide Event middleware does not call evlog. The evlog `exclude` option is not sufficient. evlog opens its own server span before it reads `exclude`, and the Startup and Liveness Probes must have no span. The test for a probe path is `matchesProbe`, which is made from the Probe declaration. A `health.probe.result` counter keeps the information. The Readiness Probe keeps its span, because it does work.
- **One request id.** The `requestId` middleware owns the id. It writes the id onto the Wide Event, so the event and the response header show the same value.
- **Sampling.** The head rate for `info` events comes from `NODE_ENV`, read as a `Config`. It is 10% when `NODE_ENV` is `production`, and 100% for each other value or no value, so local debugging sees each event. There is no sampling variable of our own: evlog already reads `NODE_ENV` for its other defaults. If production does not set `NODE_ENV=production`, it keeps each `info` event. The tail rule always keeps a status of 400 or more, and a duration of 2000 ms or more.
- **Metric names and units follow OpenTelemetry semantic conventions.** `http.server.request.duration` is a histogram in seconds, not a `Metric.timer` in milliseconds, so that dashboards know it.
- **The request metric has no route label.** The middleware runs outside routing and knows only the raw path. A raw path label becomes too many series when a route gets a path parameter. Use traces for analysis by path.
- **Telemetry stays out of `app`.** Tests drive `app` and send nothing to a collector.
- **`Layer.provide(server, observability)`, not `Layer.merge`.** Telemetry starts first and stops last, so spans and buffered Wide Events from the shutdown are flushed.
- **The OTLP endpoint is a `Config`.** If the exporters read the env themselves, a wrong value drops spans with no error. As a `Config`, it is a `ConfigError` at startup. The evlog drain is built from the same `Config` values (endpoint and `Redacted` headers). `apps/effect` has no `evlog.config.ts`.
