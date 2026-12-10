---
status: accepted
---

# Maple is the Telemetry Backend

The local `grafana/otel-lgtm` stack (Grafana, Prometheus, Tempo, Loki and Pyroscope in one container) was too complex for this template, and an agent could not query it without more tools. We decide that **Maple** is the **Telemetry Backend** ([`apps/effect/GLOSSARY.md`](../../apps/effect/GLOSSARY.md)) of both apps: the `maple` binary on the developer's computer (Maple Local), and the same binary self-hosted in production. The apps send plain OTLP over HTTP, so a change to another backend changes only env values.

- **Maple Local is one process** with an embedded store. `bun maple:start` runs it offline with its usage telemetry off. It listens only on `127.0.0.1:4318`. `docker/` keeps only Postgres.
- **The Effect app uses the OTLP exporters of Effect** (`Otlp.layer` from `effect/observability`), not an OpenTelemetry SDK. This removed `@effect/opentelemetry` and seven `@opentelemetry/*` packages. Each log record carries the native trace context, so a log links to its trace with no derived field. The same layer works on Node and Bun. Its Wide Events go to the same endpoint through the evlog OTLP drain, which also writes the native trace context ([`apps/effect` ADR-0002](../../apps/effect/docs/adr/0002-observability-is-an-effect-layer-not-a-preload.md)).
- **The Hono app does not change.** It sends OTLP to the same port with the OpenTelemetry `NodeSDK` and the evlog drain.
- **The Effect app reads the endpoint and the optional headers as `Config`**, so a bad value is a `ConfigError` at startup. The headers are `Redacted`.
- **Production is the self-hosted binary, behind TLS.** The apps send the ingest key, never the access token. [`docs/observability.md`](../observability.md) gives the steps.
- **Agents query Maple with its CLI**, which prints JSON. Only Maple Cloud has an MCP server.

## Considered options

- **Keep `grafana/otel-lgtm`.** Rejected: five databases in one container, a query language for each signal, and a log-to-trace link that needed a setting no repo file had.
- **`@maple-dev/effect-sdk`.** Rejected: a thin wrapper of the same exporters that sends JSON only, reads `MAPLE_*` env names and ties the code to one vendor.
- **Keep `@effect/opentelemetry` and change only the endpoint.** Rejected: seven packages on SDK 2.x (Hono is on 3.x), and its logger writes the trace id as an attribute.
- **Maple Cloud.** Rejected: it costs money each month. It is the only option with MCP, alerts and multi-user access. A fork that needs these changes only env values.

## Consequences

- Each developer installs the `maple` binary one time. The repo cannot pin its version.
- Maple is source-available (FSL-1.1). Self-hosting it for our own apps is permitted. Selling it as a competing service is not.
- The self-hosted binary has no alerts and no multi-user access.
