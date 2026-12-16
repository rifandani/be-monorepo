import { text } from "node:stream/consumers";

import { answerHook } from "./hook-answer.ts";
import { giveAnswer } from "./hook-event.ts";

const answer = answerHook(await text(process.stdin));

giveAnswer(answer, process);
