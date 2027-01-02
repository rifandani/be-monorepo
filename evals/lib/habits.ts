import type { Grade } from "./gates.ts";
import type { ToolCall, Transcript } from "./transcript.ts";

const HEREDOC =
  /<<-?\s*(?<quote>['"]?)(?<tag>\w+)\k<quote>[\s\S]*?\n\s*\k<tag>\b/gu;

const withoutHeredocs = (command: string) => command.replaceAll(HEREDOC, "");

const RECURSIVE_GREP =
  /(?:^|[\n;&|(]|\bcommand\s|\bxargs\s)\s*(?:\/usr\/bin\/)?grep\s+(?:-\S+\s+)*(?:-[A-Za-z]*[rR][A-Za-z]*|--recursive)\b|\bfind\b[^\n]*\|\s*xargs\b[^\n]*\bgrep\b/u;

const SHELL_FAILURES =
  /no matches found|\(eval\):\d+: |Operation not permitted|command not found|OSStatus|unrecognized option|regex parse error|known GitHub host/u;

const commandOf = ({ input }: ToolCall) => input.command ?? "";

const describe = (calls: readonly ToolCall[]) =>
  calls
    .map(
      (call) =>
        `${commandOf(call).slice(0, 160)}${call.isError ? ` => ${call.output.slice(0, 160)}` : ""}`
    )
    .join("\n");

const none = (name: string, calls: readonly ToolCall[]): Grade => ({
  detail: describe(calls),
  isPass: calls.length === 0,
  name,
});

const CHANGED_CODE = /^\+\+\+ b\/.*\.[cm]?[jt]sx?$/mu;

const FEEDBACK =
  /bun run test(?::cov)?(?:[^\n]*--since-last-run|\s*(?:$|[\n;&|>)]|2>))|bun (?:run )?check:pr\b/u;

const runsFeedback = ({ commands }: Transcript): Grade => {
  const isPass = commands.some((call) => FEEDBACK.test(commandOf(call)));

  return {
    detail: isPass ? "" : "code changed, but the affected tests did not run",
    isPass,
    name: "habit-affected-tests",
  };
};

const gradeShell = ({ commands }: Transcript): Grade[] => [
  none(
    "habit-no-recursive-grep",
    commands.filter((call) =>
      RECURSIVE_GREP.test(withoutHeredocs(commandOf(call)))
    )
  ),
  none(
    "habit-no-shell-failure",
    commands.filter((call) => call.isError && SHELL_FAILURES.test(call.output))
  ),
];

export const gradeHabits = (transcript: Transcript, patch: string): Grade[] => [
  ...gradeShell(transcript),
  ...(CHANGED_CODE.test(patch) ? [runsFeedback(transcript)] : []),
];
