import { execFile } from "node:child_process";

import { APP_DIR } from "./app-process.ts";
import type { CommandCase } from "./surfaces.ts";
import type { CommandRun } from "./verify-core.ts";

const COMMAND_LIMIT_MILLIS = 60_000;

export const runCommand = async (
  surface: string,
  { args }: CommandCase,
  signal: AbortSignal
): Promise<CommandRun> => {
  const { promise, resolve } = Promise.withResolvers<CommandRun>();

  const child = execFile(
    "node",
    ["src/app/cli-node.ts", ...args],
    {
      cwd: APP_DIR,
      env: { PATH: process.env.PATH },
      killSignal: "SIGKILL",
      signal,
      timeout: COMMAND_LIMIT_MILLIS,
    },
    (error, stdout, stderr) => {
      resolve({
        args,
        exitCode: child.exitCode ?? error?.message ?? "no exit code",
        stderr,
        stdout,
        surface,
      });
    }
  );

  return promise;
};
