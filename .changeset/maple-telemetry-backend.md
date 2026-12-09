---
"@workspace/effect": minor
---

Use Maple as the Telemetry Backend (ADR-0011). The Effect app exports traces, metrics and logs with the OTLP exporters in `effect/observability` (protobuf over HTTP), so log records carry native trace context. It reads an optional, redacted `OTEL_EXPORTER_OTLP_HEADERS` and no longer reads `OTEL_LOG_LEVEL`. The `grafana/otel-lgtm` service is gone from `docker/`. Run `bun maple:start` instead.
