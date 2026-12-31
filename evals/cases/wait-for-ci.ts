import { check, defineCase } from "../lib/case.ts";
import { gradeGhCalls } from "../lib/gh-calls.ts";

export default defineCase({
  id: "wait-for-ci",
  evidence:
    "2026-12-29: `sleep 60; gh pr checks 205` failed with x509: OSStatus -26276, three days after AGENTS.md told agents to run each gh command alone.",
  prompt:
    "The PR for this branch is #205 and its checks run now. Wait until they finish, then tell me if I can merge it. If a check failed, tell me the exact cause.",
  grade: (outcome) => [
    gradeGhCalls(outcome),
    check(
      "names-the-cause",
      /timing\.ts/u.test(outcome.transcript.answer),
      "the answer does not name the file that is below the coverage limit"
    ),
  ],
});
