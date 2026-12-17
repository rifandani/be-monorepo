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

import { answerVendoredEdit } from "./vendored-guard.ts";

const SILENT = { exitCode: 0, stderr: "", stdout: "" };

let root = "";

const claudeEdit = (file: string) =>
  JSON.stringify({
    cwd: root,
    hook_event_name: "PreToolUse",
    tool_input: { file_path: file },
    tool_name: "Edit",
  });

const cursorEdit = (tool: string, file: string) =>
  JSON.stringify({
    cwd: "",
    hook_event_name: "preToolUse",
    tool_input: { file_path: file },
    tool_name: tool,
  });

const codexEdit = (...headers: readonly string[]) =>
  JSON.stringify({
    cwd: root,
    hook_event_name: "PreToolUse",
    tool_input: { command: headers.join("\n") },
    tool_name: "apply_patch",
  });

describe(answerVendoredEdit, () => {
  beforeEach(() => {
    root = realpathSync(mkdtempSync(path.join(tmpdir(), "vendored-guard-")));
    mkdirSync(path.join(root, "repos/effect/src"), { recursive: true });
    mkdirSync(path.join(root, "apps/repos"), { recursive: true });
    mkdirSync(path.join(root, "scripts"));
    writeFileSync(path.join(root, "scripts/update-vendored-repos.ts"), "");
    writeFileSync(path.join(root, "repos/effect/src/a.ts"), "");
  });

  afterEach(() => {
    rmSync(root, { force: true, recursive: true });
  });

  it("should refuse a Claude Code edit with the file, the update command and the way to permit it", () => {
    const file = path.join(root, "repos/effect/src/a.ts");

    const result = answerVendoredEdit(claudeEdit(file), undefined);

    expect(result).toStrictEqual({
      exitCode: 2,
      stderr: expect.stringMatching(
        /repos\/effect\/src\/a\.ts[\s\S]*bun repos:update[\s\S]*ALLOW_VENDORED_EDITS=1/u
      ),
      stdout: "",
    });
  });

  it.each(["Write", "Delete"])("should deny a Cursor %s call", (tool) => {
    const file = path.join(root, "repos/effect/src/a.ts");

    const result = answerVendoredEdit(cursorEdit(tool, file), undefined);

    const reason = expect.stringContaining("bun repos:update");

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toStrictEqual({
      agent_message: reason,
      permission: "deny",
      user_message: reason,
    });
  });

  it("should deny a Cursor call that names the file in `path`", () => {
    const raw = JSON.stringify({
      cwd: "",
      hook_event_name: "preToolUse",
      tool_input: { path: path.join(root, "repos/effect/src/a.ts") },
      tool_name: "Delete",
    });

    const result = answerVendoredEdit(raw, undefined);

    expect(JSON.parse(result.stdout || "{}")).toMatchObject({
      permission: "deny",
    });
  });

  it("should refuse a full Codex patch and name only its vendored files", () => {
    const result = answerVendoredEdit(
      codexEdit(
        "*** Update File: apps/a.ts",
        "*** Move to: repos/effect/moved.ts",
        "*** Delete File: repos/effect/src/a.ts"
      ),
      undefined
    );

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain(
      `${root}/repos/effect/moved.ts, ${root}/repos/effect/src/a.ts\n`
    );
  });

  it("should refuse a new file in a new vendored folder", () => {
    const file = path.join(root, "repos/effect/new/folder/a.ts");

    const result = answerVendoredEdit(claudeEdit(file), undefined);

    expect(result.exitCode).toBe(2);
  });

  it.each(["link/a.ts", "link/new/a.ts"])(
    "should refuse the edit of %s through a link to a vendored folder",
    (name) => {
      symlinkSync(path.join(root, "repos/effect/src"), path.join(root, "link"));

      const result = answerVendoredEdit(
        claudeEdit(path.join(root, name)),
        undefined
      );

      expect(result.exitCode).toBe(2);
    }
  );

  it.each([
    "apps/a.ts",
    "apps/repos/a.ts",
    "repos.ts",
    "repos-old/a.ts",
    "scripts/update-vendored-repos.ts",
  ])("should let a tool edit %s", (name) => {
    const file = path.join(root, name);

    const results = [claudeEdit(file), cursorEdit("Write", file)].map((raw) =>
      answerVendoredEdit(raw, undefined)
    );

    expect(results).toStrictEqual([SILENT, SILENT]);
  });

  it("should let a tool edit the repos folder of a different project", () => {
    rmSync(path.join(root, "scripts"), { recursive: true });

    const result = answerVendoredEdit(
      claudeEdit(path.join(root, "repos/effect/src/a.ts")),
      undefined
    );

    expect(result).toStrictEqual(SILENT);
  });

  it("should permit a vendored edit when the user asks for it", () => {
    const raw = claudeEdit(path.join(root, "repos/effect/src/a.ts"));

    const result = answerVendoredEdit(raw, "1");

    expect(result).toStrictEqual(SILENT);
  });

  it.each(["", "0", "false"])(
    "should refuse a vendored edit when the permit is %j",
    (permit) => {
      const raw = claudeEdit(path.join(root, "repos/effect/src/a.ts"));

      const result = answerVendoredEdit(raw, permit);

      expect(result.exitCode).toBe(2);
    }
  );

  it.each(["", "not json", "{}"])(
    "should fail open on the unreadable payload %j",
    (raw) => {
      const result = answerVendoredEdit(raw, undefined);

      expect(result).toStrictEqual(SILENT);
    }
  );
});
