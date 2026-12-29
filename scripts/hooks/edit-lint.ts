import { existsSync, realpathSync } from "node:fs";
import path from "node:path";

import { editedFiles } from "./edited-files.ts";
import { isCursorToolEvent, SILENT } from "./hook-event.ts";
import type { HookAnswer } from "./hook-event.ts";

const OUTPUT_LIMIT = 8000;

const LINTED_FILE = /\.(?:[cm]?[jt]s|[jt]sx|astro|svelte|vue)$/u;

const PERMIT_IGNORED_FILES = "--no-error-on-unmatched-pattern";

type LintTool = "oxfmt" | "oxlint";

interface LintResult {
  readonly ok: boolean;
  readonly output: string;
}

const LINT_PASSES: LintResult = { ok: true, output: "" };

export const fixFiles = (
  files: readonly string[],
  run: (tool: LintTool, args: readonly string[]) => LintResult
): LintResult => {
  const linted = files.filter((file) => LINTED_FILE.test(file));

  const lint = (...flags: readonly string[]) =>
    linted.length === 0
      ? LINT_PASSES
      : run("oxlint", [
          ...flags,
          "--disable-nested-config",
          PERMIT_IGNORED_FILES,
          ...linted,
        ]);

  const isFixed = lint("--fix").ok || lint("--fix").ok;
  const format = run("oxfmt", ["--write", PERMIT_IGNORED_FILES, ...files]);
  const lintAfterFormat = isFixed ? LINT_PASSES : lint();

  return {
    ok: lintAfterFormat.ok && format.ok,
    output: [lintAfterFormat, format]
      .flatMap(({ ok, output }) => (ok ? [] : [output]))
      .join("\n"),
  };
};

export const answerEdit = (
  raw: string,
  root: string,
  lint: (files: readonly string[]) => LintResult
): HookAnswer => {
  const files = editedFiles(raw)
    .filter((file) => existsSync(file))
    .map((file) => realpathSync(file))
    .filter((file) => file.startsWith(`${realpathSync(root)}${path.sep}`));

  if (files.length === 0) {
    return SILENT;
  }

  const { ok, output } = lint(files);

  if (ok) {
    return SILENT;
  }

  const report = `${output.trim().slice(0, OUTPUT_LIMIT)}\n`;

  return isCursorToolEvent(raw)
    ? { ...SILENT, stdout: JSON.stringify({ additional_context: report }) }
    : { ...SILENT, exitCode: 2, stderr: report };
};
