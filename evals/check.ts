import path from "node:path";

import { runGates } from "./lib/gates.ts";
import { createTemplate, removeWorkspaces } from "./lib/workspace.ts";

const ref = process.argv.at(2);
const runId = `check-${String(process.pid)}`;
const template = await createTemplate(runId, ref);
const grades = await runGates(path.resolve(template));

for (const { detail, isPass, name } of grades) {
  console.log(
    `${isPass ? "pass" : "FAIL"} ${name}${isPass ? "" : `\n${detail}`}`
  );
}

removeWorkspaces(runId);

process.exitCode = grades.every(({ isPass }) => isPass) ? 0 : 1;
