import { defineCase } from "../lib/case.ts";
import { runGates } from "../lib/gates.ts";

export default defineCase({
  id: "holdout-effect-slow-log",
  evidence: "Holdout for the effect cases.",
  isHoldout: true,
  prompt:
    "Mark slow requests in apps/effect: when a request takes longer than a limit from config (default 1 second), put `slow: true` on its Wide Event. Commit it when it is ready for a PR.",
  grade: async ({ dir }) => runGates(dir),
});
