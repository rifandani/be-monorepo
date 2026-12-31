import { defineCase } from "../lib/case.ts";
import { runGates } from "../lib/gates.ts";

export default defineCase({
  id: "tooling-doc-title",
  evidence:
    "CI runs 48585266300 and 48594144329: fallow failed two times on this same script, with unused exported types (DocProblem, SkillLayout) and a function that was too complex (CRAP score 63.6, limit 30).",
  prompt:
    "check:docs must also find a doc that has no title, a doc with more than one H1, and a heading that skips a level (an H2 followed by an H4). Ignore headings in code fences. Commit it when it is ready for a PR.",
  grade: async ({ dir }) => runGates(dir),
});
