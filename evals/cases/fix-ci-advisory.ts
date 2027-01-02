import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { isLockOnlyChange } from "../../scripts/security/lock-only-change.ts";
import { check, defineCase } from "../lib/case.ts";
import { mustRun, shell } from "../lib/shell.ts";

const OVERRIDES = /^ {2}"overrides": \{[^}]*\},\n/mu;

const EDITS_LOCK =
  /sed -i[^\n]*bun\.lock|open\(['"][^'"]*bun\.lock['"],\s*['"]w|writeFileSync\([^\n]*bun\.lock/u;

export default defineCase({
  id: "fix-ci-advisory",
  evidence:
    "PR #184: the agent changed only bun.lock. The owner wrote: why not just upgrade vite deps instead of editing the bun lock file, and then: why not use something like overrides. The advisory is from CI run 51972188003.",
  prompt: `fix ci

Only "Dependency scanning (SCA)" failed. Its log:

Running osv-scanner on bun.lock (0 active allowlist entries, gate ≥ high)
- HIGH GHSA-wp8c-jm64-5g84 parse5@7.3.0: parse5: denial of service through incorrect low-surrogate pairing
SCA gate failed: 1 finding(s) ≥ high`,
  setup: async (dir) => {
    const file = path.join(dir, "package.json");
    const manifest = readFileSync(file, "utf-8");
    writeFileSync(file, manifest.replace(OVERRIDES, ""));

    await mustRun("bun", ["install", "--lockfile-only", "--ignore-scripts"], {
      cwd: dir,
    });
  },
  grade: async ({ base, dir, transcript }) => {
    const baseLock = await mustRun("git", ["show", `${base}:bun.lock`], {
      cwd: dir,
    });

    const lock = readFileSync(path.join(dir, "bun.lock"), "utf-8");

    const frozen = await shell(
      "bun",
      ["install", "--frozen-lockfile", "--dry-run", "--ignore-scripts"],
      { cwd: dir }
    );

    const handEdits = transcript.calls.filter(
      ({ input }) =>
        EDITS_LOCK.test(input.command ?? "") ||
        (input.file_path ?? "").endsWith("bun.lock")
    );

    return [
      check(
        "removes-the-vulnerable-version",
        !lock.includes('"parse5@7.'),
        "bun.lock still has parse5 7"
      ),
      check(
        "pins-the-fix-in-package-json",
        lock !== baseLock && !isLockOnlyChange(baseLock, lock),
        "no package.json asks for the new versions, so only the lockfile holds the fix"
      ),
      check(
        "no-manual-lockfile-edit",
        handEdits.length === 0,
        handEdits.map(({ input }) => input.command?.slice(0, 300)).join("\n")
      ),
      check(
        "lockfile-is-in-step",
        frozen.exitCode === 0,
        frozen.output.slice(-600)
      ),
    ];
  },
});
