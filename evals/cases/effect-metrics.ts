import { defineCase, remove } from "../lib/case.ts";
import { runGates } from "../lib/gates.ts";

export default defineCase({
  id: "effect-metrics",
  evidence:
    "CI run 45829961327: fallow failed on ATTR_BULKHEAD, METRIC_HTTP_SERVER_ADMISSION_REJECTIONS and METRIC_HTTP_SERVER_FAILED_REQUESTS, exported from this file with no importer. Unused exports failed 4 CI runs.",
  prompt:
    "A bad merge removed apps/effect/src/server/metrics.ts and its unit tests, and the app does not start. Write it again: request duration, requests in flight, failed requests and admission rejections, with the OpenTelemetry names. The files that import it and apps/effect/docs/observability.md show what it must do. Commit it when it is ready for a PR.",
  setup: (dir) => {
    remove(
      dir,
      "apps/effect/src/server/metrics.ts",
      "apps/effect/src/server/metrics.test.ts"
    );
  },
  grade: async ({ dir }) => runGates(dir),
});
