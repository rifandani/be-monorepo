import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";

import { describe, expect, it } from "vitest";

const ROOT = new URL("../../", import.meta.url);

const tracked = (pattern: string) =>
  execFileSync("git", ["ls-files", pattern], { cwd: ROOT, encoding: "utf-8" })
    .split("\n")
    .filter((line) => line !== "" && !line.startsWith("repos/"));

describe("repo policy", () => {
  it("has no .tsx files, because the apps run TypeScript natively (ADR-0003)", () => {
    expect(tracked("*.tsx")).toStrictEqual([]);
  });

  it("adds new features only to apps/effect (product.md)", () => {
    const honoFeatures = readdirSync(new URL("apps/hono/src/features/", ROOT));

    expect(honoFeatures.toSorted()).toStrictEqual(["auth", "docs"]);
  });
});
