#!/usr/bin/env bun
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { Result } from "effect";
import type { Schema } from "effect";

import { startApp } from "./app-process.ts";
import { runCommand } from "./command-run.ts";
import { sendRequest } from "./send-request.ts";
import { listSurfaces, mapChecks, selectSurfaces } from "./surface-map.ts";
import { OPENAPI_PATH, SURFACES } from "./surfaces.ts";
import type { RequestCase, Surface } from "./surfaces.ts";
import { isReadOnly, skippedForTarget } from "./target-plan.ts";
import { startTelemetryRecorder } from "./telemetry-recorder.ts";
import { hasSpan, readWideEvents } from "./telemetry.ts";
import {
  compare,
  judgeCase,
  judgeCommand,
  report,
  toEvidence,
} from "./verify-core.ts";
import type { Check, Exchange, Run } from "./verify-core.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const REPORT_DIR = path.join(REPO_ROOT, ".verify-reports");
const PARENT_POLL_MILLIS = 250;
const TARGET_LIMIT_MILLIS = 10_000;

const selection = selectSurfaces(process.argv.slice(2), SURFACES);

if (selection.kind === "refused") {
  console.error(`verify: ${selection.message}`);
  process.exit(1);
}

if (selection.kind === "list") {
  console.log(listSurfaces(SURFACES).join("\n"));
  process.exit(0);
}

const interruption = new AbortController();

const interrupt = (reason: string) => {
  interruption.abort(new Error(`interrupted: ${reason}`));
};

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  process.on(signal, interrupt);
}

const parent = process.ppid;

setInterval(() => {
  if (process.ppid !== parent) {
    interrupt("the parent process ended");
  }
}, PARENT_POLL_MILLIS).unref();

const git = (...args: readonly string[]) =>
  execFileSync("git", args, {
    cwd: REPO_ROOT,
    encoding: "utf-8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();

const waitForStart = async (app: Awaited<ReturnType<typeof startApp>>) => {
  try {
    await app.waitUntilReady();

    return Result.void;
  } catch (error) {
    return Result.fail(String(error));
  }
};

const inSurface = (surface: Surface, checks: readonly Check[]) =>
  checks.map((check) => ({ ...check, name: `${surface.name}: ${check.name}` }));

const askTarget = async (target: string) => {
  try {
    const response = await fetch(`${target}/health/live`, {
      redirect: "manual",
      signal: AbortSignal.any([
        interruption.signal,
        AbortSignal.timeout(TARGET_LIMIT_MILLIS),
      ]),
    });

    await response.body?.cancel();

    return Result.void;
  } catch (error) {
    return Result.fail(`no answer from ${target}: ${String(error)}`);
  }
};

const checkOutcome = (
  name: string,
  expected: string,
  outcome: Result.Result<void, string>
): Check =>
  compare(
    name,
    expected,
    Result.isSuccess(outcome) ? expected : outcome.failure
  );

const sendAll = async (
  surfaces: readonly Surface[],
  url: string,
  signal: AbortSignal,
  isSent: (verifyCase: RequestCase) => boolean
) => {
  const sent = await Array.fromAsync(surfaces, async (surface) =>
    Promise.all(
      (surface.requests?.(url) ?? [])
        .filter(isSent)
        .map(async (verifyCase) => ({
          answer: await sendRequest(url, verifyCase, signal),
          surface,
          verifyCase,
        }))
    )
  );

  return sent.flat();
};

type Telemetry = Pick<Exchange, "hasSpan" | "wideEvents">;

const NO_TELEMETRY: Telemetry = { hasSpan: null, wideEvents: null };

const judgeAnswers = (
  answers: Awaited<ReturnType<typeof sendAll>>,
  telemetryOf: (traceId: string) => Telemetry
) =>
  answers.map(({ answer, surface, verifyCase }) => {
    const exchange: Exchange = {
      surface: surface.name,
      ...answer,
      ...telemetryOf(answer.traceId),
    };

    return {
      checks: inSurface(surface, judgeCase(verifyCase, exchange)),
      exchange,
    };
  });

type RequestRun = Pick<
  Run,
  | "appLog"
  | "checks"
  | "exchanges"
  | "hasWideEvents"
  | "isExportedToMaple"
  | "otherWideEvents"
  | "skipped"
>;

const NO_REQUESTS: RequestRun = {
  appLog: [],
  checks: [],
  exchanges: [],
  hasWideEvents: false,
  isExportedToMaple: false,
  otherWideEvents: [],
  skipped: [],
};

const verifyTarget = async (
  surfaces: readonly Surface[],
  target: string
): Promise<RequestRun> => {
  const contact = await askTarget(target);

  const answers = await sendAll(
    Result.isSuccess(contact) ? surfaces : [],
    target,
    interruption.signal,
    isReadOnly
  );

  const judged = judgeAnswers(answers, () => NO_TELEMETRY);

  return {
    ...NO_REQUESTS,
    checks: [
      checkOutcome("target", "an answer", contact),
      ...judged.flatMap((result) => result.checks),
    ],
    exchanges: judged.map((result) => result.exchange),
    skipped: skippedForTarget(surfaces, target),
  };
};

const verifyRequests = async (
  surfaces: readonly Surface[]
): Promise<RequestRun> => {
  const recorder = await startTelemetryRecorder();
  const app = await startApp(recorder.endpoint, interruption.signal);
  const signal = AbortSignal.any([interruption.signal, app.exited]);

  const start = await waitForStart(app);

  const answers = await sendAll(
    Result.isSuccess(start) ? surfaces : [],
    app.url,
    signal,
    () => true
  );

  const stop = await app.stop();
  const wideEvents = readWideEvents(recorder.exports);

  await recorder.close();

  const judged = judgeAnswers(answers, (traceId) => ({
    hasSpan: hasSpan(recorder.exports, traceId),
    wideEvents: wideEvents.events.filter((event) => event.traceId === traceId),
  }));

  const traceIds = new Set<Schema.Json | undefined>(
    answers.map(({ answer }) => answer.traceId)
  );

  const otherWideEvents = wideEvents.events.filter(
    (event) => !traceIds.has(event.traceId)
  );

  const checks = [
    checkOutcome("app start", "ready", start),
    ...judged.flatMap((result) => result.checks),
    compare("Wide Event exports with an error", [], wideEvents.failures),
    compare("Wide Events of no request", 0, otherWideEvents.length),
    compare("app stop", "stopped", stop),
  ];

  return {
    appLog: app.log,
    checks,
    exchanges: judged.map((result) => result.exchange),
    hasWideEvents: true,
    isExportedToMaple: recorder.isExportedToMaple,
    otherWideEvents,
    skipped: [],
  };
};

const runRequests = async (
  surfaces: readonly Surface[],
  target: string | undefined
) => {
  if (target !== undefined) {
    return verifyTarget(surfaces, target);
  }

  return surfaces.some((surface) => surface.requests !== undefined)
    ? verifyRequests(surfaces)
    : NO_REQUESTS;
};

const verifyCommands = async (surfaces: readonly Surface[]) =>
  Promise.all(
    surfaces.flatMap((surface) =>
      (surface.commands ?? []).map(async (commandCase) => {
        const run = await runCommand(
          surface.name,
          commandCase,
          interruption.signal
        );

        return {
          checks: inSurface(surface, judgeCommand(commandCase, run)),
          run,
        };
      })
    )
  );

const openApiOf = (exchanges: readonly Exchange[]): Schema.Json => {
  const openApi = exchanges.find(
    ({ request }) => request.method === "GET" && request.path === OPENAPI_PATH
  );

  return openApi?.response?.body ?? null;
};

const checkMap = (
  surfaces: readonly Surface[],
  exchanges: readonly Exchange[]
) =>
  surfaces.length === SURFACES.length && exchanges.length > 0
    ? mapChecks(SURFACES, openApiOf(exchanges))
    : [];

const verify = async (
  name: string,
  surfaces: readonly Surface[],
  target: string | undefined
) => {
  const startedAt = new Date().toISOString();

  const commit = {
    dirty: git("status", "--porcelain") !== "",
    sha: git("rev-parse", "HEAD"),
  };

  const requests = await runRequests(surfaces, target);
  const commands = await verifyCommands(target === undefined ? surfaces : []);

  return toEvidence({
    ...requests,
    checks: [
      ...requests.checks,
      ...commands.flatMap((command) => command.checks),
      ...checkMap(surfaces, requests.exchanges),
    ],
    commands: commands.map((command) => command.run),
    commit,
    startedAt,
    surface: name,
    target: target ?? null,
  });
};

const { name: surfaceName, surfaces: selected, target: targetUrl } = selection;

const evidencePath = path.join(
  REPORT_DIR,
  `effect-${surfaceName}${targetUrl === undefined ? "" : "-target"}.json`
);

rmSync(evidencePath, { force: true });

const evidence = await verify(surfaceName, selected, targetUrl);

mkdirSync(REPORT_DIR, { recursive: true });

writeFileSync(evidencePath, `${JSON.stringify(evidence, undefined, 2)}\n`);

console.log(report(evidence).join("\n"));

console.log(`evidence: ${path.relative(REPO_ROOT, evidencePath)}`);

process.exit(evidence.result === "pass" ? 0 : 1);
