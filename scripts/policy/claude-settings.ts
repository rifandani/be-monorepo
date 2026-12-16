import { readFileSync } from "node:fs";

import { Schema } from "effect";

const SETTINGS = new URL("../../.claude/settings.json", import.meta.url);

const decodeSettings = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      permissions: Schema.Struct({ deny: Schema.Array(Schema.String) }),
    })
  ),
  { errors: "all" }
);

export const deniedReads = (): readonly string[] =>
  decodeSettings(readFileSync(SETTINGS, "utf-8")).permissions.deny.flatMap(
    (rule) => /^Read\((?<glob>.+)\)$/u.exec(rule)?.groups?.glob ?? []
  );
