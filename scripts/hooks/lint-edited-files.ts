import { spawnSync } from "node:child_process";
import path from "node:path";
import { text } from "node:stream/consumers";

import { answerEdit, fixFiles } from "./edit-lint.ts";
import { giveAnswer } from "./hook-event.ts";

const root = path.resolve(import.meta.dirname, "../..");

const answer = answerEdit(await text(process.stdin), root, (files) =>
  fixFiles(files, (tool, args) => {
    const { error, status, stderr, stdout } = spawnSync(
      path.join(root, "node_modules/.bin", tool),
      args,
      { cwd: root, encoding: "utf-8" }
    );

    return {
      ok: status === 0,
      output: error === undefined ? `${stdout}${stderr}` : error.message,
    };
  })
);

giveAnswer(answer, process);
