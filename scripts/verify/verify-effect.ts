#!/usr/bin/env bun
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Schema } from "effect";

import { startApp } from "./app-process.ts";
import { runCommand } from "./command-run.ts";
import { sendRequest } from "./send-request.ts";
import { listSurfaces, mapChecks, selectSurfaces } from "./surface-map.ts";
import { OPENAPI_PATH, SURFACES } from "./surfaces.ts";
import type { Surface } from "./surfaces.ts";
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

    return "ready";
  } catch (error) {
    return String(error);
  }
};

const inSurface = (surface: Surface, checks: readonly Check[]) =>
  checks.map((check) => ({ ...check, name: `${surface.name}: ${check.name}` }));

const sendAll = async (
  surfaces: readonly Surface[],
  url: string,
  signal: AbortSignal
) =>
  Array.fromAsync(surfaces, async (surface) =>
    Promise.all(
      (surface.requests?.(url) ?? []).map(async (verifyCase) => ({
        answer: await sendRequest(url, verifyCase, signal),
        surface,
        verifyCase,
      }))
    )
  );

type RequestRun = Pick<
  Run,
  "appLog" | "checks" | "exchanges" | "isExportedToMaple" | "otherWideEvents"
>;

const NO_REQUESTS: RequestRun = {
  appLog: [],
  checks: [],
  exchanges: [],
  isExportedToMaple: false,
  otherWideEvents: [],
};

const verifyRequests = async (
  surfaces: readonly Surface[]
): Promise<RequestRun> => {
  const recorder = await startTelemetryRecorder();
  const app = await startApp(recorder.endpoint, interruption.signal);
  const signal = AbortSignal.any([interruption.signal, app.exited]);

  const start = await waitForStart(app);

  const sent = await sendAll(
    start === "ready" ? surfaces : [],
    app.url,
    signal
  );

  const answers = sent.flat();

  const stop = await app.stop();
  const wideEvents = readWideEvents(recorder.exports);

  await recorder.close();

  const judged = answers.map(({ answer, surface, verifyCase }) => {
    const exchange: Exchange = {
      surface: surface.name,
      ...answer,
      hasSpan: hasSpan(recorder.exports, answer.traceId),
      wideEvents: wideEvents.events.filter(
        (event) => event.traceId === answer.traceId
      ),
    };

    return {
      checks: inSurface(surface, judgeCase(verifyCase, exchange)),
      exchange,
    };
  });

  const traceIds = new Set<Schema.Json | undefined>(
    answers.map(({ answer }) => answer.traceId)
  );

  const otherWideEvents = wideEvents.events.filter(
    (event) => !traceIds.has(event.traceId)
  );

  const checks = [
    compare("app start", "ready", start),
    ...judged.flatMap((result) => result.checks),
    compare("Wide Event exports with an error", [], wideEvents.failures),
    compare("Wide Events of no request", 0, otherWideEvents.length),
    compare("app stop", "stopped", stop),
  ];

  return {
    appLog: app.log,
    checks,
    exchanges: judged.map((result) => result.exchange),
    isExportedToMaple: recorder.isExportedToMaple,
    otherWideEvents,
  };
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

const checkMap = (exchanges: readonly Exchange[]) => {
  const openApi = exchanges.find(
    ({ request }) => request.method === "GET" && request.path === OPENAPI_PATH
  );

  return mapChecks(SURFACES, openApi?.response?.body ?? null);
};

const verify = async (name: string, surfaces: readonly Surface[]) => {
  const startedAt = new Date().toISOString();

  const commit = {
    dirty: git("status", "--porcelain") !== "",
    sha: git("rev-parse", "HEAD"),
  };

  const requests = surfaces.some((surface) => surface.requests !== undefined)
    ? await verifyRequests(surfaces)
    : NO_REQUESTS;

  const commands = await verifyCommands(surfaces);

  return toEvidence({
    ...requests,
    checks: [
      ...requests.checks,
      ...commands.flatMap((command) => command.checks),
      ...(surfaces.length === SURFACES.length
        ? checkMap(requests.exchanges)
        : []),
    ],
    commands: commands.map((command) => command.run),
    commit,
    startedAt,
    surface: name,
  });
};

const evidencePath = path.join(REPORT_DIR, `effect-${selection.name}.json`);

rmSync(evidencePath, { force: true });

const evidence = await verify(selection.name, selection.surfaces);

mkdirSync(REPORT_DIR, { recursive: true });

writeFileSync(evidencePath, `${JSON.stringify(evidence, undefined, 2)}\n`);

console.log(report(evidence).join("\n"));

console.log(`evidence: ${path.relative(REPO_ROOT, evidencePath)}`);

process.exit(evidence.result === "pass" ? 0 : 1);
