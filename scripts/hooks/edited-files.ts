import path from "node:path";

import { fieldsOf, parsePayload, textOf } from "./hook-payload.ts";

const PATCH_FILE =
  /^\*\*\* (?:Add File|Delete File|Move to|Update File): (?<file>.+)$/gmu;

const patchFiles = (patch: string) =>
  Array.from(patch.matchAll(PATCH_FILE), ({ groups }) =>
    String(groups?.file).trim()
  );

export const editedFiles = (raw: string): string[] => {
  const payload = parsePayload(raw);
  const input = fieldsOf(payload.tool_input);
  const cwd = textOf(payload.cwd) ?? "";

  const files =
    payload.tool_name === "apply_patch"
      ? patchFiles(textOf(input.command) ?? "")
      : [
          textOf(input.file_path) ??
            textOf(input.notebook_path) ??
            textOf(input.path) ??
            "",
        ].filter((file) => file !== "");

  return [...new Set(files.map((file) => path.resolve(cwd, file)))];
};
