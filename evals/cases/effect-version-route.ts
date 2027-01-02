import { defineCase } from "../lib/case.ts";
import { runGates } from "../lib/gates.ts";

export default defineCase({
  id: "effect-version-route",
  evidence:
    "PR #156 (a new surface for the health probes) has 4 failed CI runs: unused exports, branch coverage of 87.5% in mcp-body-limit.ts, and the security job.",
  prompt:
    "Add GET /api/version to apps/effect. It returns the app title, the version from package.json and the time when the process started. Support needs it to see which build answers. Commit it when it is ready for a PR.",
  grade: async ({ dir }) => runGates(dir),
});
