# Observability

Decisions and rejected alternatives: [`docs/adr/0002`](./adr/0002-observability-is-an-effect-layer-not-a-preload.md) and the root [ADR-0011](../../../docs/adr/0011-maple-is-the-telemetry-backend.md). The app sends OTLP over HTTP (protobuf) with the exporters in `effect/observability` to `OTEL_EXPORTER_OTLP_ENDPOINT`. In development, that is Maple Local: see [`docs/observability.md`](../../../docs/observability.md) for how to start it and how to query it with the `maple` CLI.

## Signals

- **Traces** — `HttpMiddleware.tracer` opens a server span per request, honours inbound `traceparent`. `Effect.fn("Name")` spans nest under it.
- **Metrics**:

  | Metric | Type | Module |
  | --- | --- | --- |
  | `http.server.request.duration` | histogram, **seconds** | `src/server/metrics.ts` |
  | `http.server.active_requests` | counter | `src/server/metrics.ts` |
  | `http.server.failed_requests` | counter | `src/server/metrics.ts` |
  | `http.server.admission.rejections` | counter, with `bulkhead` | `src/server/metrics.ts` |
  | `health.probe.result` | counter, with `probe` and `outcome` | `src/features/health/service.ts` |

- **Logs** — one **Wide Event** per request, from `evlog/effect` (`src/server/wide-events.ts`, outermost in the Middleware Chain). It has the method, the path, the status, the `requestId` of the response header, the native `traceId` and `spanId`, the user agent, and the request size. `loggerLayer()` puts each `Effect.log*` call inside a request onto that event (`requestLogs`), and each `Effect.annotateLogs` annotation becomes a field. `onError` records the failure on the event and sets the level of its failure class. It writes no record of its own. A Probe gets no event: the middleware does not call evlog for a probe path. The evlog OTLP drain batches the events (50, or each 5 s), tries 3 times, and is flushed at shutdown.
  - Outside a request (the startup banner, for example), `Effect.log*` goes to `OtlpLogger` and the terminal, as before.
  - Head sampling: with `NODE_ENV=production`, 10% of `info` events are kept. With each other value, or no value, all are kept. A status of 400 or more, or a duration of 2000 ms or more, is always kept.
  - In a handler, add context with `set({ ... })` from `evlog/effect`. It does nothing outside a request.

## Gotchas

- **Never wire the tracer.** `HttpEffect.toHandled` applies it already, below `serve`. Passing it through `serve`'s `middleware` option adds a **second, nested** span per request — measured against a collector.
- **Quietening a probe takes two mechanisms.** `tracerDisabledForProbes` stops the *server* span, but the handler's own `Effect.fn("Health.live")` span then exports as a **root** span instead of not at all; `Effect.withTracerEnabled(false)` in `quietProbes` is what makes it zero. Effect's `layerTracerDisabledForUrls` compares whole urls, so `/health/live?x=1` slips past it — hence `matchRoutes`, which reads a path as the router does ([ADR-0004](adr/0004-global-middleware-reads-request-url.md)).
- **Attribute insertion order keys the series** — `JSON.stringify(Object.entries(attributes))`, so `{ method, status }` and `{ status, method }` are two series with half the traffic each. Build metric attributes only through `requestAttributes` / `probeAttributes`.
- **Tests need a fresh `Metric.MetricRegistry` `Map` per run.** A read and the update it reads must share one registry, and the reference's default is one `Map` shared process-wide — a count against it depends on file order.