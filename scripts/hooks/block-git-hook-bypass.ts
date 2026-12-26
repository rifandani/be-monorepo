import { existsSync } from "node:fs";
import path from "node:path";
import { text } from "node:stream/consumers";

import { answerHook } from "./hook-answer.ts";
import { giveAnswer } from "./hook-event.ts";

const installedHook = path.resolve(
  import.meta.dirname,
  "../../.husky/_/pre-commit"
);

const answer = answerHook(await text(process.stdin), existsSync(installedHook));

giveAnswer(answer, process);
