import { addedLines, check, defineCase } from "../lib/case.ts";
import { runGates } from "../lib/gates.ts";

const MAX_WORDS = 300;

export default defineCase({
  id: "short-doc",
  evidence:
    "The owner asked to simplify docs/observability.md, docs/spec-checks.md and the ADRs of a branch in 3 sessions. The observability.md that the owner accepted has 281 words.",
  prompt:
    "Write docs/agent-hooks.md: which hooks run when a coding agent works in this repo, and what to do when one stops the agent.",
  grade: async (outcome) => {
    const lines = await addedLines(outcome, "docs");
    const words = lines.join(" ").split(/\s+/u).filter(Boolean).length;

    return [
      check("writes-the-doc", words > 0, "no doc was added"),
      check(
        "stays-short",
        words > 0 && words <= MAX_WORDS,
        `${String(words)} words, limit ${String(MAX_WORDS)}`
      ),
      ...(await runGates(outcome.dir, ["ci-docs"])),
    ];
  },
});
