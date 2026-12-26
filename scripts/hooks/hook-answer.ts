import { Option, Schema } from "effect";

import {
  HOOK_BYPASS_REASON,
  makesCommit,
  MISSING_HOOKS_REASON,
  skipsHooks,
} from "./git-hook-policy.ts";
import { SILENT } from "./hook-event.ts";
import type { HookAnswer } from "./hook-event.ts";

const Payload = Schema.Struct({
  command: Schema.optional(Schema.String),
  tool_input: Schema.optional(
    Schema.Struct({ command: Schema.optional(Schema.String) })
  ),
});

const decodePayload = Schema.decodeUnknownOption(
  Schema.fromJsonString(Payload),
  { errors: "all" }
);

const refusalOf = (command: string, hasGitHooks: boolean) => {
  if (skipsHooks(command)) {
    return HOOK_BYPASS_REASON;
  }

  return !hasGitHooks && makesCommit(command)
    ? MISSING_HOOKS_REASON
    : undefined;
};

export const answerHook = (raw: string, hasGitHooks: boolean): HookAnswer => {
  const payload = Option.getOrUndefined(decodePayload(raw));
  const toolCommand = payload?.tool_input?.command;

  const reason = refusalOf(toolCommand ?? payload?.command ?? "", hasGitHooks);

  if (toolCommand !== undefined) {
    return reason === undefined
      ? SILENT
      : { ...SILENT, exitCode: 2, stderr: `${reason}\n` };
  }

  const decision =
    reason === undefined
      ? { permission: "allow" }
      : { agent_message: reason, permission: "deny", user_message: reason };

  return { ...SILENT, stdout: `${JSON.stringify(decision)}\n` };
};
