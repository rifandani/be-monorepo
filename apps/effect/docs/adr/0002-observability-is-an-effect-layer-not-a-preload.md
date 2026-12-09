---
status: accepted
---

# Observability is an Effect layer, not a preload

`apps/effect` installs telemetry as a layer (`Otlp.layer` from `effect/observability`, [root ADR-0011](../../../../docs/adr/0011-maple-is-the-telemetry-backend.md)) that the entrypoints provide. It does not preload an SDK as `apps/hono` does. Effect's own spans, metrics and logs go to OTLP through the layer, with no bridge code and no second logging library.

## Considered options

- **A preload, as in `apps/hono`.** Rejected for now. A preload is necessary only for auto-instrumentation of libraries that hook module loading (`instrumentation-pg` in `apps/hono`). This app has no database and no outbound HTTP client. The layer also flushes and shuts down in a finalizer that `Layer.launch` runs on `SIGINT` and `SIGTERM`. **When this app gets a database or an outbound client, add a preload for the instrumentations only, beside the layer.**
- **A second logging library (evlog).** Rejected. `Effect.log*` becomes OTLP log records with the trace id and each annotation (for example `requestId`) already on them.

## Decisions

- **The tracer needs no wiring.** `HttpEffect.toHandled` applies `HttpMiddleware.tracer` itself. If you also pass it to `serve`, each request gets two server spans.
- **Probes are metered, not traced or logged.** Three probes at one call each second give about 260k spans and 260k log lines each day, all "ok". The Startup and Liveness Probes have no span, and no probe has a request log line. A `health.probe.result` counter keeps the information. The Readiness Probe keeps its span, because it does work.
- **No sampling.** With the probes filtered, nothing is worth sampling yet. Sampling is the first setting to change at real volume.
- **Metric names and units follow OpenTelemetry semantic conventions.** `http.server.request.duration` is a histogram in seconds, not a `Metric.timer` in milliseconds, so that dashboards know it.
- **The request metric has no route label.** The middleware runs outside routing and knows only the raw path. A raw path label becomes too many series when a route gets a path parameter. Use traces for analysis by path.
- **Telemetry stays out of `app`.** Tests drive `app` and send nothing to a collector.
- **`Layer.provide(server, observability)`, not `Layer.merge`.** Telemetry starts first and stops last, so spans from the shutdown are flushed.
- **The OTLP endpoint is a `Config`.** If the exporters read the env themselves, a wrong value drops spans with no error. As a `Config`, it is a `ConfigError` at startup.
