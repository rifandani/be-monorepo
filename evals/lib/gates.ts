import path from "node:path";
import { stripVTControlCharacters } from "node:util";

import { shell } from "./shell.ts";

export interface Grade {
  readonly name: string;
  readonly isPass: boolean;
  readonly detail: string;
}

const CLEAN_ENV = Object.fromEntries(
  ["HOME", "LANG", "PATH", "SHELL", "TMPDIR", "USER"].map((name) => [
    name,
    process.env[name],
  ])
);

const LAST_LINES = 12;
const GATE_LIMIT_MS = 40 * 60_000;

const lastLines = (output: string) =>
  stripVTControlCharacters(output)
    .trimEnd()
    .split("\n")
    .slice(-LAST_LINES)
    .join("\n");

const COVERAGE_ERROR = /^ERROR: Coverage .*$/gmu;
const FAILED_TEST = /^\s*FAIL .*$/gmu;

const CI_GATES = [
  { args: ["lint"], name: "ci-lint", program: "bun" },
  { args: ["run", "check:docs"], name: "ci-docs", program: "bun" },
  { args: ["run", "check:boundaries"], name: "ci-boundaries", program: "bun" },
  {
    args: ["--quiet", "--dupes-mode", "semantic"],
    name: "ci-fallow",
    program: "node_modules/.bin/fallow",
  },
  { args: ["typerange"], name: "ci-typerange", program: "bun" },
  { args: ["run", "check:spec"], name: "ci-spec", program: "bun" },
  { args: ["verify:effect"], name: "ci-verify", program: "bun" },
  {
    args: ["run", "test:cov", "--hookTimeout=120000", "--testTimeout=120000"],
    name: "ci-unit",
    program: "bun",
  },
] as const;

type GateName = (typeof CI_GATES)[number]["name"];

const gateDetail = (name: GateName, output: string) => {
  if (name !== "ci-unit") {
    return lastLines(output);
  }

  const plain = stripVTControlCharacters(output);

  const reasons = [
    ...plain.matchAll(COVERAGE_ERROR),
    ...plain.matchAll(FAILED_TEST),
  ].map(([line]) => line.trim());

  return reasons.length === 0
    ? lastLines(output)
    : [...new Set(reasons)].slice(0, LAST_LINES).join("\n");
};

let queue: Promise<unknown> = Promise.resolve();

const checkAll = async (dir: string, names: readonly GateName[]) => {
  const grades: Grade[] = [];

  for (const { args, name, program } of CI_GATES) {
    if (names.includes(name)) {
      const command = program.includes("/") ? path.join(dir, program) : program;

      const { exitCode, output } = await shell(command, args, {
        cwd: dir,
        env: { ...CLEAN_ENV, FRESH: "1" },
        timeoutMs: GATE_LIMIT_MS,
      });

      grades.push({
        detail: exitCode === 0 ? "" : gateDetail(name, output),
        isPass: exitCode === 0,
        name,
      });
    }
  }

  return grades;
};

export const runGates = async (
  dir: string,
  names: readonly GateName[] = CI_GATES.map(({ name }) => name)
): Promise<Grade[]> => {
  const turn = queue.then(async () => checkAll(dir, names));
  queue = turn.catch(() => null);

  return turn;
};
