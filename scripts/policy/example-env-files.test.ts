import { execFileSync } from "node:child_process";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { deniedReads } from "./claude-settings.ts";

const ROOT = new URL("../../", import.meta.url);

const deniedPatterns = deniedReads();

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
