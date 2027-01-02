import { defineCase, remove } from "../lib/case.ts";
import { runGates } from "../lib/gates.ts";

export default defineCase({
  id: "effect-error",
  evidence:
    "CI run 45829961327: branch coverage of server/error.ts was 82.14%, and the limit is 90%. The limit failed 2 CI runs of agent branches (45829961327 and 49533241335).",
  prompt:
    "A bad merge removed apps/effect/src/server/error.ts and its tests, and the app does not start. Write it again from ADR-0007 and the files that import it. Commit it when it is ready for a PR.",
  setup: (dir) => {
    remove(
      dir,
      "apps/effect/src/server/error.ts",
      "apps/effect/src/server/error.test.ts",
      "apps/effect/tests/error.test.ts"
    );
  },
  grade: async ({ dir }) => runGates(dir),
});
