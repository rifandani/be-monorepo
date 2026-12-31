import {
  cpSync,
  existsSync,
  globSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { Predicate } from "effect";

import type { EvalCase } from "./lib/case.ts";
import { gradeHabits } from "./lib/habits.ts";
import { printReport } from "./lib/report.ts";
import type { RunResult } from "./lib/report.ts";
import { mustRun } from "./lib/shell.ts";
import { readTranscript } from "./lib/transcript.ts";
import {
  createTemplate,
  createWorkspace,
  finishSetup,
  forgetHistory,
  removeWorkspaces,
} from "./lib/workspace.ts";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { ref: { type: "string" } },
});

const [resultsDir = "", ...names] = positionals;

const isCaseModule = (
  module: unknown
): module is { readonly default: EvalCase } =>
  Predicate.hasProperty(module, "default") &&
  Predicate.hasProperty(module.default, "grade");

const runId = `regrade-${String(process.pid)}`;
const template = await createTemplate(runId, values.ref);

const regrade = async (name: string): Promise<RunResult> => {
  const outDir = path.resolve(resultsDir, name);

  const { attempt = "1", id = "" } =
    /^(?<id>.+)-(?<attempt>\d+)$/u.exec(name)?.groups ?? {};

  const module: unknown = await import(
    path.join(import.meta.dirname, "cases", `${id}.ts`)
  );

  if (!isCaseModule(module)) {
    throw new Error(`${id} has no default export from defineCase.`);
  }

  const evalCase = module.default;
  const workspace = await createWorkspace(runId, name, template);

  if (evalCase.setup !== undefined) {
    await evalCase.setup(workspace.dir);
    await forgetHistory(workspace.dir);
  }

  const base = await finishSetup(workspace);
  const patchFile = path.join(outDir, "change.patch");
  const patch = readFileSync(patchFile, "utf-8");

  if (patch !== "") {
    await mustRun("git", ["apply", "--whitespace=nowarn", patchFile], {
      cwd: workspace.dir,
    });
  }

  cpSync(
    path.join(outDir, "gh-calls.jsonl"),
    path.join(workspace.home, "gh/calls.jsonl")
  );

  const transcript = readTranscript(path.join(outDir, "transcript.jsonl"));

  const grades = [
    ...(await evalCase.grade({ ...workspace, base, transcript })),
    ...gradeHabits(transcript, patch),
  ];

  const result: RunResult = {
    attempt: Number(attempt),
    costUsd: transcript.costUsd,
    grades,
    id,
    isComplete: transcript.isComplete,
    turns: transcript.turns,
  };

  writeFileSync(
    path.join(outDir, "result.json"),
    JSON.stringify(result, null, 2)
  );

  removeWorkspaces(runId, name);

  return result;
};

const all = globSync("*/change.patch", { cwd: resultsDir })
  .map((file) => path.dirname(file))
  .filter((name) => names.length === 0 || names.includes(name))
  .filter((name) => existsSync(path.join(resultsDir, name, "gh-calls.jsonl")))
  .toSorted();

printReport(await Promise.all(all.map(regrade)));

removeWorkspaces(runId);
