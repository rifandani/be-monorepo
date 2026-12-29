import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { answerEdit, fixFiles } from "./edit-lint.ts";

let base = "";
let root = "";

const claudeEdit = (file: string) =>
  JSON.stringify({
    cwd: root,
    hook_event_name: "PostToolUse",
    tool_input: { file_path: file },
    tool_name: "Edit",
  });

const cursorEdit = (file: string) =>
  JSON.stringify({
    cwd: "",
    hook_event_name: "postToolUse",
    tool_input: { content: "", file_path: file },
    tool_name: "Write",
  });

const codexEdit = (...headers: readonly string[]) =>
  JSON.stringify({
    cwd: root,
    hook_event_name: "PostToolUse",
    tool_input: { command: headers.join("\n") },
    tool_name: "apply_patch",
  });

const lintFails = (files: readonly string[]) => ({
  ok: false,
  output: files.map((file) => `${file}: error`).join("\n"),
});

const lintPasses = () => ({ ok: true, output: "Finished" });

const SILENT = { exitCode: 0, stderr: "", stdout: "" };

describe(answerEdit, () => {
  beforeEach(() => {
    base = realpathSync(mkdtempSync(path.join(tmpdir(), "edit-lint-")));
    root = path.join(base, "repo");

    mkdirSync(root);
    writeFileSync(path.join(root, "a.ts"), "");
    writeFileSync(path.join(root, "b.ts"), "");
    writeFileSync(path.join(base, "outside.ts"), "");
  });

  afterEach(() => {
    rmSync(base, { recursive: true });
  });

  it("should give Claude Code the errors of the edited file with exit code 2", () => {
    const file = path.join(root, "a.ts");

    const result = answerEdit(claudeEdit(file), root, lintFails);

    expect(result).toStrictEqual({
      exitCode: 2,
      stderr: `${file}: error\n`,
      stdout: "",
    });
  });

  it("should give Codex the errors of each file that the patch keeps", () => {
    const result = answerEdit(
      codexEdit(
        "*** Update File: a.ts",
        "*** Update File: old.ts",
        "*** Move to: b.ts",
        "*** Delete File: gone.ts"
      ),
      root,
      lintFails
    );

    expect(result).toStrictEqual({
      exitCode: 2,
      stderr: `${path.join(root, "a.ts")}: error\n${path.join(root, "b.ts")}: error\n`,
      stdout: "",
    });
  });

  it("should give Cursor the errors as additional context", () => {
    const file = path.join(root, "a.ts");

    const result = answerEdit(cursorEdit(file), root, lintFails);

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toStrictEqual({
      additional_context: `${file}: error\n`,
    });
  });

  it("should keep the first errors when the text is longer than Cursor accepts", () => {
    const result = answerEdit(
      cursorEdit(path.join(root, "a.ts")),
      root,
      () => ({ ok: false, output: `first${"x".repeat(20_000)}` })
    );

    const { additional_context: context } = JSON.parse(result.stdout);

    expect(context).toMatch(/^first/u);
    expect(context.length).toBeLessThanOrEqual(10_000);
  });

  it.each([claudeEdit, cursorEdit])(
    "should say nothing when the file has no errors",
    (edit) => {
      const result = answerEdit(
        edit(path.join(root, "a.ts")),
        root,
        lintPasses
      );

      expect(result).toStrictEqual(SILENT);
    }
  );

  it("should ignore a deleted file", () => {
    const result = answerEdit(
      claudeEdit(path.join(root, "gone.ts")),
      root,
      lintFails
    );

    expect(result).toStrictEqual(SILENT);
  });

  it("should ignore a file outside the repository", () => {
    const result = answerEdit(
      claudeEdit(path.join(base, "outside.ts")),
      root,
      lintFails
    );

    expect(result).toStrictEqual(SILENT);
  });

  it("should lint a file that the tool names through a linked folder", () => {
    symlinkSync(root, path.join(base, "link"));

    const result = answerEdit(
      claudeEdit(path.join(base, "link", "a.ts")),
      root,
      lintFails
    );

    expect(result.stderr).toBe(`${path.join(root, "a.ts")}: error\n`);
  });

  it("should ignore an unreadable payload", () => {
    const result = answerEdit("not json", root, lintFails);

    expect(result).toStrictEqual(SILENT);
  });
});

const runTools = (...lintResults: readonly boolean[]) => {
  const calls: string[] = [];
  const pending = [...lintResults];

  const run = (tool: string, args: readonly string[]) => {
    calls.push([tool, ...args].join(" "));

    return tool === "oxlint"
      ? { ok: pending.shift() ?? true, output: `lint ${calls.length}` }
      : { ok: true, output: "formatted" };
  };

  return { calls, run };
};

const LINT = "--disable-nested-config --no-error-on-unmatched-pattern a.ts";

const FORMAT = "oxfmt --write --no-error-on-unmatched-pattern a.ts";

describe(fixFiles, () => {
  it("should only format a file that the linter cannot read", () => {
    const { calls, run } = runTools();

    const result = fixFiles(["a.md", "b.json"], run);

    expect(result).toStrictEqual({ ok: true, output: "" });
    expect(calls).toStrictEqual([
      "oxfmt --write --no-error-on-unmatched-pattern a.md b.json",
    ]);
  });

  it.each(["a.ts", "a.tsx", "a.mts", "a.cjs", "a.js", "a.vue"])(
    "should lint %s one time when it has no errors",
    (file) => {
      const { calls, run } = runTools(true);

      fixFiles([file, "a.md"], run);

      expect(calls).toStrictEqual([
        `oxlint --fix --disable-nested-config --no-error-on-unmatched-pattern ${file}`,
        `oxfmt --write --no-error-on-unmatched-pattern ${file} a.md`,
      ]);
    }
  );

  it("should report the errors of the formatted file, because the format moves lines", () => {
    const { calls, run } = runTools(false, false, false);

    const result = fixFiles(["a.ts"], run);

    expect(calls).toStrictEqual([
      `oxlint --fix ${LINT}`,
      `oxlint --fix ${LINT}`,
      FORMAT,
      `oxlint ${LINT}`,
    ]);
    expect(result).toStrictEqual({ ok: false, output: "lint 4" });
  });

  it("should report a file that the formatter cannot read", () => {
    const result = fixFiles(["a.json"], () => ({
      ok: false,
      output: "bad JSON",
    }));

    expect(result).toStrictEqual({ ok: false, output: "bad JSON" });
  });
});
