import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = new URL("../../", import.meta.url);

const settings = JSON.parse(
  readFileSync(new URL(".claude/settings.json", ROOT), "utf-8")
) as { permissions: { deny: string[] } };

const deniedPatterns = settings.permissions.deny.flatMap(
  (rule) => /^Read\((?<pattern>.+)\)$/u.exec(rule)?.groups?.pattern ?? []
);

const rulesThatHide = (file: string) =>
  deniedPatterns.filter(
    (pattern) =>
      path.matchesGlob(file, pattern) || path.matchesGlob(file, `**/${pattern}`)
  );

const exampleEnvFiles = execFileSync(
  "git",
  ["ls-files", "apps/*env*example*"],
  { cwd: ROOT, encoding: "utf-8" }
)
  .split("\n")
  .filter((line) => line !== "");

describe("example env files", () => {
  it("have a name that no deny rule hides from an agent", () => {
    expect(
      exampleEnvFiles.map((file) => ({ file, hiddenBy: rulesThatHide(file) }))
    ).toStrictEqual([
      { file: "apps/effect/env.example", hiddenBy: [] },
      { file: "apps/hono/env.example", hiddenBy: [] },
    ]);
  });

  it.each([
    ".env",
    "apps/effect/.env",
    "apps/effect/.env.dev",
    "apps/hono/.env.local",
    "apps/hono/.env.prod",
  ])("leave the real env file %s hidden", (file) => {
    expect(rulesThatHide(file)).not.toStrictEqual([]);
  });
});
