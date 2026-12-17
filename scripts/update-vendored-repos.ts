#!/usr/bin/env node
import path from "node:path";

import { updateVendored } from "./vendored/update-vendored.ts";
import type { VendoredRepo } from "./vendored/update-vendored.ts";

const REPOS = {
  effect: { url: "https://github.com/Effect-TS/effect.git", branch: "main" },
  hono: { url: "https://github.com/honojs/hono.git", branch: "main" },
} satisfies Record<string, VendoredRepo>;

type RepoName = keyof typeof REPOS;

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

const fail: (message: string) => never = (message) => {
  console.error(`repos:update: ${message}`);
  process.exit(1);
};

const isRepoName = (value: string): value is RepoName =>
  Object.hasOwn(REPOS, value);

const args = process.argv.slice(2);
const unknown = args.filter((arg) => !isRepoName(arg));

if (unknown.length > 0) {
  fail(
    `unknown repository: ${unknown.join(", ")}. ` +
      `Known: ${Object.keys(REPOS).join(", ")}`
  );
}

const names = args.length > 0 ? args : Object.keys(REPOS);

for (const name of names.filter(isRepoName)) {
  const prefix = `repos/${name}`;
  console.log(`${prefix}: fetching ${REPOS[name].branch}`);

  try {
    const { status, target } = updateVendored({
      prefix,
      repo: REPOS[name],
      root: REPO_ROOT,
    });

    const hash = target.slice(0, 10);

    console.log(
      status === "current"
        ? `${prefix}: already at ${hash}`
        : `${prefix}: updated to ${hash}`
    );
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}
