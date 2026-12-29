import { parsePayload } from "./hook-payload.ts";

export interface HookAnswer {
  readonly exitCode: number;
  readonly stderr: string;
  readonly stdout: string;
}

interface HookOutput {
  readonly stderr: { readonly write: (text: string) => void };
  readonly stdout: { readonly write: (text: string) => void };
  exitCode?: number | string | null | undefined;
}

export const SILENT: HookAnswer = { exitCode: 0, stderr: "", stdout: "" };

export const isCursorToolEvent = (raw: string): boolean => {
  const { hook_event_name: event } = parsePayload(raw);

  return event === "postToolUse" || event === "preToolUse";
};

export const giveAnswer = (
  { exitCode, stderr, stdout }: HookAnswer,
  output: HookOutput
): void => {
  output.stdout.write(stdout);
  output.stderr.write(stderr);
  output.exitCode = exitCode;
};
