import type { RequestCase, Surface } from "./surfaces.ts";
import { labelOf } from "./verify-core.ts";
import type { SkippedCheck } from "./verify-core.ts";

const READ_ONLY_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const NEEDS_PROCESS = "it needs access to the process";

const PROCESS_CHECKS = [
  "each request: Wide Events",
  "each request: exported span",
  "app start",
  "Wide Event exports with an error",
  "Wide Events of no request",
  "app stop",
];

export const isReadOnly = (verifyCase: RequestCase): boolean =>
  verifyCase.isReadOnly ?? READ_ONLY_METHODS.has(verifyCase.request.method);

export const skippedForTarget = (
  surfaces: readonly Surface[],
  origin: string
): readonly SkippedCheck[] => [
  ...surfaces.flatMap(({ commands, name, requests }) => [
    ...(requests?.(origin) ?? [])
      .filter((verifyCase) => !isReadOnly(verifyCase))
      .map((verifyCase) => ({
        name: `${name}: ${labelOf(verifyCase)}`,
        reason: "it is not a read-only request",
      })),
    ...(commands ?? []).map(({ args }) => ({
      name: `${name}: ${args.join(" ")}`,
      reason: NEEDS_PROCESS,
    })),
  ]),
  ...PROCESS_CHECKS.map((name) => ({ name, reason: NEEDS_PROCESS })),
];
