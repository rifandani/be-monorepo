import { text } from "node:stream/consumers";

import { answerVendoredEdit } from "./vendored-guard.ts";

const answer = answerVendoredEdit(
  await text(process.stdin),
  process.env.ALLOW_VENDORED_EDITS
);

process.stdout.write(answer.stdout);

process.stderr.write(answer.stderr);

process.exitCode = answer.exitCode;
