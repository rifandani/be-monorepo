#!/usr/bin/env bun
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { Schema } from "effect";

import { startApp } from "./app-process.ts";
import { PROBES_SURFACE } from "./surfaces.ts";
import type { Surface, VerifyCase } from "./surfaces.ts";
import { startTelemetryRecorder } from "./telemetry-recorder.ts";
import { hasSpan, readWideEvents } from "./telemetry.ts";
import { compare, judgeCase, toEvidence, report } from "./verify-core.ts";
import type { Check, Exchange } from "./verify-core.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const REPORT_DIR = path.join(REPO_ROOT, ".verify-reports");
const REQUEST_LIMIT_MILLIS = 10_000;
const PARENT_POLL_MILLIS = 250;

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

const parseJson = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json), {
  errors: "all",
});

const readBody = async (response: Response): Promise<Schema.Json> => {
  const text = await response.text();

  return response.headers.get("content-type")?.includes("json") === true
    ? parseJson(text)
    : text;
};

const readHeaders = (headers: Headers) => {
  const cookies = headers.getSetCookie();

  return {
    ...Object.fromEntries(headers),
    ...(cookies.length > 0 && { "set-cookie": cookies.join(", ") }),
  };
};

const send = async (
  url: string,
  { request }: VerifyCase,
  signal: AbortSignal
): Promise<Omit<Exchange, "hasSpan" | "wideEvents">> => {
  const traceId = randomBytes(16).toString("hex");
  const spanId = randomBytes(8).toString("hex");

  const headers = {
    ...request.headers,
    traceparent: `00-${traceId}-${spanId}-01`,
  };

  const sent = {
    request: { headers, method: request.method, path: request.path },
    traceId,
  };

  try {
    const response = await fetch(`${url}${request.path}`, {
      headers,
      method: request.method,
      redirect: "manual",
      signal: AbortSignal.any([
        signal,
        AbortSignal.timeout(REQUEST_LIMIT_MILLIS),
      ]),
    });

    return {
      ...sent,
      response: {
        body: await readBody(response),
        headers: readHeaders(response.headers),
        status: response.status,
      },
    };
  } catch (error) {
    console.error(
      `verify: ${request.method} ${request.path}: ${String(error)}`
    );

    return sent;
  }
};

const waitForStart = async (app: Awaited<ReturnType<typeof startApp>>) => {
  try {
    await app.waitUntilReady();

    return "ready";
  } catch (error) {
    return String(error);
  }
};

const verify = async (surface: Surface) => {
  const startedAt = new Date().toISOString();

  const commit = {
    dirty: git("status", "--porcelain") !== "",
    sha: git("rev-parse", "HEAD"),
  };

  const recorder = await startTelemetryRecorder();
  const app = await startApp(recorder.endpoint, interruption.signal);
  const signal = AbortSignal.any([interruption.signal, app.exited]);

  const start = await waitForStart(app);

  const answers = await Promise.all(
    (start === "ready" ? surface.cases : []).map(async (verifyCase) => ({
      answer: await send(app.url, verifyCase, signal),
      verifyCase,
    }))
  );

  const stop = await app.stop();
  const wideEvents = readWideEvents(recorder.exports);

  await recorder.close();

  const judged = answers.map(({ verifyCase, answer }) => {
    const exchange: Exchange = {
      ...answer,
      hasSpan: hasSpan(recorder.exports, answer.traceId),
      wideEvents: wideEvents.filter(
        (event) => event.traceId === answer.traceId
      ),
    };

    return { checks: judgeCase(verifyCase, exchange), exchange };
  });

  const traceIds = new Set<Schema.Json | undefined>(
    answers.map(({ answer }) => answer.traceId)
  );

  const otherWideEvents = wideEvents.filter(
    (event) => !traceIds.has(event.traceId)
  );

  const checks: Check[] = [
    compare("app start", "ready", start),
    ...judged.flatMap((result) => result.checks),
    compare("Wide Events of no request", 0, otherWideEvents.length),
    compare("app stop", "stopped", stop),
  ];

  return toEvidence({
    appLog: app.log,
    checks,
    commit,
    exchanges: judged.map((result) => result.exchange),
    isExportedToMaple: recorder.isExportedToMaple,
    otherWideEvents,
    startedAt,
    surface: surface.name,
  });
};

const evidencePath = path.join(
  REPORT_DIR,
  `effect-${PROBES_SURFACE.name}.json`
);

rmSync(evidencePath, { force: true });

const evidence = await verify(PROBES_SURFACE);

mkdirSync(REPORT_DIR, { recursive: true });

writeFileSync(evidencePath, `${JSON.stringify(evidence, undefined, 2)}\n`);

console.log(report(evidence).join("\n"));

console.log(`evidence: ${path.relative(REPO_ROOT, evidencePath)}`);

process.exit(evidence.result === "pass" ? 0 : 1);
