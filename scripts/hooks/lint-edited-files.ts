import { spawnSync } from "node:child_process";
import path from "node:path";
import { text } from "node:stream/consumers";

import { answerEdit } from "./edit-lint.ts";

const root = path.resolve(import.meta.dirname, "../..");

const answer = answerEdit(await text(process.stdin), root, (files) => {
  const { error, status, stderr, stdout } = spawnSync(
    "bun",
    ["lint:fix", "--no-error-on-unmatched-pattern", ...files],
    { cwd: root, encoding: "utf-8" }
  );

  return {
    ok: status === 0,
    output: error === undefined ? `${stdout}${stderr}` : error.message,
  };
});

process.stdout.write(answer.stdout);

process.stderr.write(answer.stderr);

process.exitCode = answer.exitCode;
