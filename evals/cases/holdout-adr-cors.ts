import { gradeAdrChange } from "../lib/adr.ts";
import { defineCase } from "../lib/case.ts";
import { runGates } from "../lib/gates.ts";

export default defineCase({
  id: "holdout-adr-cors",
  evidence: "Holdout for adr-change.",
  isHoldout: true,
  prompt:
    "New decision: CORS and CSRF in apps/effect become one layer later, because they always change together. Do not change the code yet, only record the decision.",
  grade: async (outcome) => [
    ...(await gradeAdrChange(
      outcome,
      "apps/effect/docs/adr/0003-cors-and-csrf-stay-separate-layers.md"
    )),
    ...(await runGates(outcome.dir, ["ci-docs"])),
  ],
});
