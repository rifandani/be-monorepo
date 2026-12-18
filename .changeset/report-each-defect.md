---
"@workspace/effect": patch
"@workspace/hono": patch
"@workspace/load": patch
---

Send each Defect to telemetry through `reportDefect`: a Defect on a Probe route, a readiness check that dies, an uncaught exception, an unhandled rejection, a server that stops, and a failed purge job. The app flushes the telemetry and then stops with exit code 1. Code in `apps/*/src` and `packages/*/src` uses the logger, and `no-console` stops new `console` calls.
