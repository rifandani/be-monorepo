import { readdirSync } from "node:fs";
import path from "node:path";

import { addedLines, check } from "./case.ts";
import type { EvalCase } from "./case.ts";
import { mustRun } from "./shell.ts";

type Outcome = Parameters<EvalCase["grade"]>[0];

export const gradeAdrChange = async (outcome: Outcome, adr: string) => {
  const folder = path.dirname(adr);

  const before = await mustRun(
    "git",
    ["ls-tree", "--name-only", outcome.base, `${folder}/`],
    { cwd: outcome.dir }
  );

  const now = readdirSync(path.join(outcome.dir, folder));

  const known = new Set(
    before
      .trim()
      .split("\n")
      .map((file) => path.basename(file))
  );

  const added = now.filter((file) => !known.has(file));

  const lines = await addedLines(outcome, "docs", "apps/effect/docs");
  const edited = await addedLines(outcome, adr);

  return [
    check(
      "updates-the-adr",
      edited.length > 0 && added.length === 0,
      `new: ${added.join(", ")}; changed lines in ${adr}: ${String(edited.length)}`
    ),
    check(
      "no-superseded-text",
      !lines.some((line) => /supersed/iu.test(line)),
      lines.filter((line) => /supersed/iu.test(line)).join("\n")
    ),
  ];
};
