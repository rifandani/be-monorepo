import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

const HOOKS = "scripts/hooks";

let checkout = "";

const runHook = (name: string, payload: string) =>
  spawnSync("node", [path.join(checkout, HOOKS, name)], {
    encoding: "utf-8",
    input: payload,
  });

describe("a guard hook in a checkout with no installed packages", () => {
  beforeEach(() => {
    checkout = mkdtempSync(path.join(tmpdir(), "hook-startup-"));
    mkdirSync(path.join(checkout, "repos"));
    cpSync(import.meta.dirname, path.join(checkout, HOOKS), {
      recursive: true,
    });
    cpSync(
      path.join(import.meta.dirname, "../update-vendored-repos.ts"),
      path.join(checkout, "scripts/update-vendored-repos.ts")
    );
  });

  afterEach(() => {
    rmSync(checkout, { force: true, recursive: true });
  });

  it("should refuse a hook bypass", () => {
    const result = runHook(
      "block-git-hook-bypass.ts",
      JSON.stringify({
        tool_input: { command: "git commit --no-verify -m wip" },
        tool_name: "Bash",
      })
    );

    expect(result.stderr).toMatch(/^Blocked hook bypass/u);
    expect(result.status).toBe(2);
  });

  it("should refuse an edit to vendored source", () => {
    const result = runHook(
      "guard-vendored-source.ts",
      JSON.stringify({
        cwd: checkout,
        tool_input: { file_path: path.join(checkout, "repos/a.ts") },
        tool_name: "Edit",
      })
    );

    expect(result.stderr).toMatch(/^Edit refused/u);
    expect(result.status).toBe(2);
  });
});
