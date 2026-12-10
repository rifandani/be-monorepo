# @workspace/effect

## 1.3.0

### Minor Changes

- 6d1c18e: Log one evlog Wide Event for each request (`evlog/effect`, ADR-0002). The router's own log line is gone. `onError` records the failure on the event and sets the level of its failure class. The event has the `x-request-id` of the response. A Probe gives no event. With `NODE_ENV=production`, 10% of `info` events are kept. A failed or slow request is always kept.
- 0236940: Use Maple as the Telemetry Backend (ADR-0011). The Effect app exports traces, metrics and logs with the OTLP exporters in `effect/observability` (protobuf over HTTP), so log records carry native trace context. It reads an optional, redacted `OTEL_EXPORTER_OTLP_HEADERS` and no longer reads `OTEL_LOG_LEVEL`. The `grafana/otel-lgtm` service is gone from `docker/`. Run `bun maple:start` instead.

## 1.2.0

### Minor Changes

- Add one capability contract and a resilience policy, with lint rules that enforce them. Adopt rat-stack lint rules, lint cleanup, runtime validation, test hardening, property-based tests, and dependency bumps (Node 26.13.1).

## 1.1.1

### Patch Changes

- Add k6 load test scenarios for the Hono and Effect apps and update workspace tooling and documentation.

## 1.1.0

### Minor Changes

- 9fa8d53: Add Effect HTTP API app and align workspace apps on Effect 4 GA. Refresh vendored Effect and Hono subtrees, unify vendored repo update scripts, and dissolve the former shared core package into the Hono app.
