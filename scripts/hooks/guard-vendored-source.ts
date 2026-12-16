import { text } from "node:stream/consumers";

import { giveAnswer } from "./hook-event.ts";
import { answerVendoredEdit } from "./vendored-guard.ts";

const answer = answerVendoredEdit(
  await text(process.stdin),
  process.env.ALLOW_VENDORED_EDITS
);

giveAnswer(answer, process);
