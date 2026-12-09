# Maple is the Telemetry Backend

> Recorded on 2026-12-09, because the local `grafana/otel-lgtm` stack (Grafana, Prometheus, Tempo, Loki and Pyroscope in one container) was too complex for what this template needs, and an agent could not query it without more tools. The fe-monorepo made the same change in its ADR-0018.

**Maple** is the Telemetry Backend of both apps. In development, it is the `maple` binary on the computer of the developer (Maple Local). In production, it is the same binary on a server that we run (self-hosted). The apps send plain OTLP over HTTP, so a change to another backend changes only env values.

## Vocabulary

**Telemetry Backend** is defined in [`apps/effect/GLOSSARY.md`](../../apps/effect/GLOSSARY.md).

## Decisions

- **Maple Local replaces `grafana/otel-lgtm`.** Install it one time with `brew install Makisuo/tap/maple`. Then run `bun maple:start` (`MAPLE_TELEMETRY=off maple start --offline -d`). It is one process with an embedded ClickHouse store in `~/.maple/data`. It listens only on `127.0.0.1:4318` (OTLP over HTTP, the dashboard and the query API). `MAPLE_TELEMETRY=off` stops the CLI from sending its own usage data to `ingest.maple.dev`, and `--offline` serves the dashboard from the binary.
- **`docker/` keeps only Postgres.** `bun compose:up` starts Postgres. The `otel-lgtm` service, its data folder and `docker/.env.example` are gone.
- **The Effect app uses the OTLP exporters that are in Effect, not an OpenTelemetry SDK.** `apps/effect/src/server/observability.ts` is `Otlp.layer` from `effect/observability`, with `OtlpSerialization.layerProtobuf` and `FetchHttpClient`. `src/app/main.ts` provides the two transport layers. This removes `@effect/opentelemetry` and seven `@opentelemetry/*` packages. `@opentelemetry/semantic-conventions` stays, because it only gives the metric and attribute names. The same layer works on Node and on Bun.
- **A log record carries the native trace context.** `OtlpLogger` sets `traceId` and `spanId` on each log record of a span. A log in Maple links to its trace with no derived field. This replaces the last bullet of [`apps/effect` ADR-0002](../../apps/effect/docs/adr/0002-observability-is-an-effect-layer-not-a-preload.md).
- **The Hono app does not change.** It sends OTLP over HTTP to the same port, 4318, with the OpenTelemetry `NodeSDK` and the evlog OTLP drain.
- **Each app reads `OTEL_EXPORTER_OTLP_ENDPOINT`.** The examples use `http://127.0.0.1:4318`, because Maple Local listens only on IPv4. `localhost` also works on Bun and Node, which try IPv4 after IPv6.
- **The Effect app reads an optional `OTEL_EXPORTER_OTLP_HEADERS`.** It is the OpenTelemetry format, for example `Authorization=Bearer%20<ingest key>`. The app reads it as a `Redacted` value, so a log of the config does not show the key. `OtlpHeaders` (`src/shared/otlp-headers.ts`) refuses a value that is not `key=value` pairs, with a `ConfigError` at startup. When the value is not set, the app sends no headers, which is correct for Maple Local.
- **`OTEL_LOG_LEVEL` is gone from the Effect app.** It set only the OpenTelemetry JS `diag` logger. The Hono app keeps it.
- **Production is the self-hosted binary, not Maple Cloud.** The binary runs with `maple start --host 0.0.0.0 --advertise-host <host> --offline`, with `MAPLE_LOCAL_INGEST_KEY` (protects OTLP ingest) and `MAPLE_LOCAL_ACCESS_TOKEN` (protects the dashboard, the query API and raw SQL), behind a TLS reverse proxy. The apps send the ingest key in `OTEL_EXPORTER_OTLP_HEADERS`, never the access token. [`docs/observability.md`](../observability.md) gives the steps.
- **Agents query Maple with its CLI.** The `maple` binary has no MCP server (only Maple Cloud has one, at `https://api.maple.dev/mcp`). The `maple` CLI prints JSON (`maple services`, `traces`, `trace`, `logs`, `metrics`, `diagnose`, `query`). It reads the local server, or a remote one when `MAPLE_LOCAL_URL` and `MAPLE_LOCAL_ACCESS_TOKEN` are in the shell env of the agent.

## Considered Options

- **Keep `grafana/otel-lgtm`** — rejected. Five databases in one container, a data folder of more than 100 MB, a separate query language for each signal, and a log-to-trace link that needs a datasource setting that no repo file had. An agent could not query it without more tools.
- **`@maple-dev/effect-sdk` (`Maple.layer`)** — rejected. It is a thin wrapper around the same `Otlp` exporters, but it sends JSON only, reads `MAPLE_*` env names, does not read `NODE_ENV`, and ties the code to one vendor.
- **Keep `@effect/opentelemetry` `NodeSdk` and change only the endpoint** — rejected. It keeps seven packages on the OpenTelemetry SDK 2.x line (the Hono app is on 3.x), and its logger writes the trace id as an attribute, not as native trace context.
- **Maple Cloud** — rejected. It costs money each month. It is the only option with an MCP server, alerting and multi-user access. A fork that wants these changes only the env values.
- **Maple's agent skills (`bunx skills add MapleTechLabs/maple/skills`)** — rejected. They target Maple Cloud and its MCP server. The CLI commands in [`docs/observability.md`](../observability.md) are enough for Maple Local.

## Consequences

- `bun maple:start` and `bun maple:stop` replace the telemetry part of `bun compose:up`.
- The developer installs the `maple` binary one time. The repo cannot pin its version.
- Maple is source-available (FSL-1.1, Apache 2.0 two years after each release). Self-hosting it for our own apps is permitted. Selling it as a service that competes with Maple is not.
- The self-hosted binary has no alerting and no multi-user access. A team that needs them moves to Maple Cloud or to another backend, and changes only env values.
- `apps/effect/src/shared/otlp-headers.test.ts` and `config.test.ts` prove the header format, the default and that the key stays redacted. `observability.ts` stays outside the coverage gate ([ADR-0001](./0001-unit-tests-are-pure-module-logic-and-api-routes-only.md)).
