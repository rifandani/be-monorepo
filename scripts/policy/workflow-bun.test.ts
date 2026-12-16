import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const ROOT = new URL("../../", import.meta.url);

const FIX_VERSION =
  "Use oven-sh/setup-bun with only `bun-version-file: package.json`.";

const FIX_INSTALL = "Use `bun ci`.";

const SETUP_BUN = /uses:\s*["']?oven-sh\/setup-bun@/u;

const VERSION_FILE = /^\s*bun-version-file:\s*["']?package\.json["']?\s*$/mu;

const OWN_VERSION =
  /\bbun-version["']?\s*:|\boven\/bun\b|\bbun\.(?:sh|com)\/install\b|\bbun upgrade\b|(?<![\w-])bun@/u;

const GLOBAL_NPM_BUN =
  /\bnpm\b(?=[^&;|]*\s(?:-g|--global)(?:\s|$))[^&;|]*\sbun(?:["'\s]|$)/u;

const CHANGES_LOCKFILE =
  /\bbun (?:-\S+(?: [^\s-]\S*)? )*(?:add|i|install|remove|rm|update)\b(?!.*--frozen-lockfile)/u;

const bunProblems = (workflow: string): string[] => {
  const text = workflow.replaceAll(/(?:^|\s)#.*$/gmu, "");

  const setupSteps = text
    .split(/^(?=\s*- )/mu)
    .filter((step) => SETUP_BUN.test(step));

  const lines = text.split("\n").map((line) => line.trim());

  return [
    ...setupSteps
      .filter((step) => !VERSION_FILE.test(step))
      .map(() => `setup-bun does not read package.json. ${FIX_VERSION}`),
    ...lines
      .filter((line) => OWN_VERSION.test(line) || GLOBAL_NPM_BUN.test(line))
      .map((line) => `"${line}" selects a Bun version. ${FIX_VERSION}`),
    ...lines
      .filter((line) => CHANGES_LOCKFILE.test(line))
      .map((line) => `"${line}" can change the lockfile. ${FIX_INSTALL}`),
  ];
};

const workflowFiles = execFileSync(
  "git",
  ["ls-files", ".github/*.yml", ".github/*.yaml"],
  { cwd: ROOT, encoding: "utf-8" }
)
  .split("\n")
  .filter((line) => line !== "");

const setupStep = (input: string) => `
      - name: Install bun
        uses: oven-sh/setup-bun@v2
        with:
          ${input}

      - name: Install deps
        run: bun ci
`;

describe("workflow Bun policy", () => {
  it.each(workflowFiles)(
    "%s reads the Bun version from package.json and keeps the lockfile frozen",
    (file) => {
      expect(
        bunProblems(readFileSync(new URL(file, ROOT), "utf-8"))
      ).toStrictEqual([]);
    }
  );

  it("accepts a step that reads package.json", () => {
    expect(
      bunProblems(setupStep("bun-version-file: package.json"))
    ).toStrictEqual([]);
  });

  it.each([
    ["a pinned version", setupStep("bun-version: 1.4.0")],
    ["latest", setupStep("bun-version: latest")],
    ["a different version file", setupStep("bun-version-file: .bun-version")],
    ["a setup step with no input", "      - uses: oven-sh/setup-bun@v2\n"],
    [
      "a version next to the version file",
      setupStep("bun-version-file: package.json\n          bun-version: 1.4.0"),
    ],
    ["a Bun container image", "    container: oven/bun:1.4.0\n"],
    ["the install script", "run: curl -fsSL https://bun.sh/install | bash\n"],
    ["a global npm install", "run: npm install -g bun@1.4.0\n"],
    ["a global npm install with no version", "run: npm install -g bun\n"],
    ["a short global npm install", "run: npm i --global bun\n"],
    ["a global npm install with a late flag", "run: npm install bun -g\n"],
    ["a global install of two packages", "run: npm add -g tsx bun\n"],
  ])("refuses %s", (_case, workflow) => {
    expect(bunProblems(workflow)).not.toStrictEqual([]);
  });

  it.each([
    "bun install",
    "bun i",
    "bun add left-pad",
    "bun update",
    "bun --cwd apps/hono install",
    "bun --cwd=apps/hono add left-pad",
    "bun --silent install",
  ])("refuses `%s`, because it can change the lockfile", (command) => {
    expect(bunProblems(`        run: ${command}\n`)).toStrictEqual([
      `"run: ${command}" can change the lockfile. ${FIX_INSTALL}`,
    ]);
  });

  it.each([
    "bun ci",
    "bun --cwd apps/hono ci",
    "bun --cwd apps/hono install --frozen-lockfile",
    "bun install --frozen-lockfile",
    "bun run install-browsers",
    "npm install -g portless",
    "npm install -g portless && bun ci",
    "npm install -g bun-types",
  ])("accepts `%s`", (command) => {
    expect(bunProblems(`        run: ${command}\n`)).toStrictEqual([]);
  });
});
