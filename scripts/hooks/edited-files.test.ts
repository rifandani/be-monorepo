import { describe, expect, it } from "vitest";

import { editedFiles } from "./edited-files.ts";

const patchCall = (...lines: readonly string[]) =>
  JSON.stringify({
    cwd: "/repo/apps",
    hook_event_name: "PostToolUse",
    tool_input: {
      command: ["*** Begin Patch", ...lines, "*** End Patch"].join("\n"),
    },
    tool_name: "apply_patch",
  });

describe(editedFiles, () => {
  it.each(["Write", "Edit"])(
    "should read the file of a Claude Code %s call",
    (tool) => {
      const result = editedFiles(
        JSON.stringify({
          cwd: "/repo",
          hook_event_name: "PostToolUse",
          tool_input: { file_path: "/repo/src/a b.ts", new_string: "x" },
          tool_name: tool,
        })
      );

      expect(result).toStrictEqual(["/repo/src/a b.ts"]);
    }
  );

  it("should read the notebook of a Claude Code NotebookEdit call", () => {
    const result = editedFiles(
      JSON.stringify({
        cwd: "/repo",
        hook_event_name: "PreToolUse",
        tool_input: { new_source: "x", notebook_path: "/repo/a.ipynb" },
        tool_name: "NotebookEdit",
      })
    );

    expect(result).toStrictEqual(["/repo/a.ipynb"]);
  });

  it.each(["file_path", "path"])(
    "should read the file of a Cursor Write call that names it in %s",
    (field) => {
      const result = editedFiles(
        JSON.stringify({
          cwd: "",
          hook_event_name: "postToolUse",
          tool_input: { content: "x", [field]: "/repo/src/a.ts" },
          tool_name: "Write",
          workspace_roots: ["/repo"],
        })
      );

      expect(result).toStrictEqual(["/repo/src/a.ts"]);
    }
  );

  it("should read each file that a Codex patch adds, updates, moves or deletes", () => {
    const result = editedFiles(
      patchCall(
        "*** Add File: new file.ts",
        "+export {};",
        "*** Update File: ../old.ts",
        "*** Move to: moved.ts",
        "@@",
        "-a",
        "+b",
        "*** Delete File: gone.ts"
      )
    );

    expect(result).toStrictEqual([
      "/repo/apps/new file.ts",
      "/repo/old.ts",
      "/repo/apps/moved.ts",
      "/repo/apps/gone.ts",
    ]);
  });

  it("should read the file names of a patch with CRLF line ends", () => {
    const result = editedFiles(patchCall("*** Update File: a.ts\r", "@@\r"));

    expect(result).toStrictEqual(["/repo/apps/a.ts"]);
  });

  it("should not read a patch header that is file content", () => {
    const result = editedFiles(
      patchCall(
        "*** Update File: a.ts",
        "@@",
        " *** Add File: context.ts",
        "+*** Add File: added.ts"
      )
    );

    expect(result).toStrictEqual(["/repo/apps/a.ts"]);
  });

  it("should name a file one time when a patch names it two times", () => {
    const result = editedFiles(
      patchCall("*** Update File: a.ts", "@@", "*** Update File: a.ts")
    );

    expect(result).toStrictEqual(["/repo/apps/a.ts"]);
  });

  it("should not read a patch header in a shell command", () => {
    const result = editedFiles(
      JSON.stringify({
        tool_input: { command: "*** Add File: a.ts" },
        tool_name: "Bash",
      })
    );

    expect(result).toStrictEqual([]);
  });

  it.each([
    "",
    "not json",
    "[]",
    "{}",
    '{"tool_input":{"file_path":1}}',
    '{"tool_input":{},"tool_name":"apply_patch"}',
  ])("should find no file in the unreadable payload %j", (raw) => {
    const result = editedFiles(raw);

    expect(result).toStrictEqual([]);
  });
});
