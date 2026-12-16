import { Option, Schema } from "effect";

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

const CursorEvent = Schema.Struct({
  hook_event_name: Schema.Literals(["postToolUse", "preToolUse"]),
});

const decodeCursorEvent = Schema.decodeUnknownOption(
  Schema.fromJsonString(CursorEvent),
  { errors: "all" }
);

export const isCursorToolEvent = (raw: string): boolean =>
  Option.isSome(decodeCursorEvent(raw));

export const giveAnswer = (
  { exitCode, stderr, stdout }: HookAnswer,
  output: HookOutput
): void => {
  output.stdout.write(stdout);
  output.stderr.write(stderr);
  output.exitCode = exitCode;
};
