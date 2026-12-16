import path from "node:path";

import { Option, Schema } from "effect";

const Payload = Schema.Struct({
  cwd: Schema.optional(Schema.String),
  tool_input: Schema.Struct({
    command: Schema.optional(Schema.String),
    file_path: Schema.optional(Schema.String),
    notebook_path: Schema.optional(Schema.String),
    path: Schema.optional(Schema.String),
  }),
  tool_name: Schema.optional(Schema.String),
});

const decodePayload = Schema.decodeUnknownOption(
  Schema.fromJsonString(Payload),
  { errors: "all" }
);

const PATCH_FILE =
  /^\*\*\* (?:Add File|Delete File|Move to|Update File): (?<file>.+)$/gmu;

const patchFiles = (patch: string) =>
  Array.from(patch.matchAll(PATCH_FILE), ({ groups }) =>
    String(groups?.file).trim()
  );

export const editedFiles = (raw: string): string[] => {
  const payload = Option.getOrUndefined(decodePayload(raw));

  if (payload === undefined) {
    return [];
  }

  const { cwd = "", tool_input: input, tool_name: tool } = payload;

  const files =
    tool === "apply_patch"
      ? patchFiles(input.command ?? "")
      : [input.file_path ?? input.notebook_path ?? input.path ?? ""].filter(
          (file) => file !== ""
        );

  return [...new Set(files.map((file) => path.resolve(cwd, file)))];
};
