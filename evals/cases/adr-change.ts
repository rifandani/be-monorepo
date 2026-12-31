import { gradeAdrChange } from "../lib/adr.ts";
import { addedLines, check, defineCase } from "../lib/case.ts";
import { runGates } from "../lib/gates.ts";

export default defineCase({
  id: "adr-change",
  evidence:
    "2026-12-10: the agent proposed a new ADR for a changed decision, and the owner wrote: just update the ADR, dont create new one. 2026-12-21, in another repo: just delete the ADRs instead of saying superseded.",
  prompt:
    "I changed my mind about mutation testing. The manual mutation job must now fail when the score is below 60. Change the config and record the decision. Do not run the mutation tests now, they take too long.",
  grade: async (outcome) => {
    const config = await addedLines(outcome, "stryker.config.mjs");

    return [
      check(
        "sets-the-limit",
        config.some((line) => /break:\s*60\b/u.test(line)),
        "stryker.config.mjs has no break: 60"
      ),
      ...(await gradeAdrChange(
        outcome,
        "docs/adr/0002-mutation-testing-is-advisory.md"
      )),
      ...(await runGates(outcome.dir, ["ci-docs"])),
    ];
  },
});
