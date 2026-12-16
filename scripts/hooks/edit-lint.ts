import { existsSync, realpathSync } from "node:fs";
import path from "node:path";

import { Option, Schema } from "effect";

import { editedFiles } from "./edited-files.ts";
import type { HookAnswer } from "./hook-answer.ts";

const CursorEvent = Schema.Struct({
  hook_event_name: Schema.Literal("postToolUse"),
});

const decodeCursorEvent = Schema.decodeUnknownOption(
  Schema.fromJsonString(CursorEvent),
  { errors: "all" }
);

const OUTPUT_LIMIT = 8000;

interface LintResult {
  readonly ok: boolean;
  readonly output: string;
}

const SILENT: HookAnswer = { exitCode: 0, stderr: "", stdout: "" };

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

  return Option.isSome(decodeCursorEvent(raw))
    ? { ...SILENT, stdout: JSON.stringify({ additional_context: report }) }
    : { ...SILENT, exitCode: 2, stderr: report };
};
