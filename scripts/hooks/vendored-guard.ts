import { existsSync, realpathSync } from "node:fs";
import path from "node:path";

import { editedFiles } from "./edited-files.ts";
import { isCursorToolEvent, SILENT } from "./hook-event.ts";
import type { HookAnswer } from "./hook-event.ts";

const UPDATE_SCRIPT = "scripts/update-vendored-repos.ts";

const resolveLinks = (file: string): string =>
  existsSync(file)
    ? realpathSync.native(file)
    : path.join(resolveLinks(path.dirname(file)), path.basename(file));

const isVendored = (file: string): boolean => {
  const folder = path.dirname(file);

  if (folder === file) {
    return false;
  }

  return (
    (path.basename(folder) === "repos" &&
      existsSync(path.join(path.dirname(folder), UPDATE_SCRIPT))) ||
    isVendored(folder)
  );
};

const refusal = (files: readonly string[]) =>
  [
    `Edit refused: ${files.join(", ")}`,
    "`repos/` holds vendored source that must stay equal to its upstream.",
    "To update a vendored repository, run `bun repos:update`.",
    "To permit an edit on purpose, the user must start the agent with ALLOW_VENDORED_EDITS=1 in its environment.",
  ].join("\n");

export const answerVendoredEdit = (
  raw: string,
  permit: string | undefined
): HookAnswer => {
  const files = editedFiles(raw)
    .map((file) => resolveLinks(file))
    .filter((file) => isVendored(file));

  if (permit === "1" || files.length === 0) {
    return SILENT;
  }

  const reason = refusal(files);

  return isCursorToolEvent(raw)
    ? {
        ...SILENT,
        stdout: JSON.stringify({
          agent_message: reason,
          permission: "deny",
          user_message: reason,
        }),
      }
    : { ...SILENT, exitCode: 2, stderr: `${reason}\n` };
};
