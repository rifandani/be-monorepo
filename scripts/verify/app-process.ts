import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { stripVTControlCharacters } from "node:util";

import { listenOnFreePort } from "./telemetry-recorder.ts";

export const APP_DIR = path.resolve(import.meta.dirname, "../../apps/effect");
const START_LIMIT_MILLIS = 90_000;
const STOP_LIMIT_MILLIS = 15_000;
const POLL_MILLIS = 100;
const NOT_READY = 503;
const ANSWER_LIMIT_MILLIS = 5000;

const findFreePort = async () => {
  const server = createServer();
  const port = await listenOnFreePort(server);

  server.close();
  await once(server, "close");

  return port;
};

type StopOutcome = "exited early" | "killed" | "stopped";

export const startApp = async (
  otlpEndpoint: string,
  interrupted: AbortSignal
) => {
  const port = await findFreePort();

  interrupted.throwIfAborted();

  const url = `http://127.0.0.1:${String(port)}`;
  const log: string[] = [];

  const child = spawn("node", ["src/app/node.ts"], {
    cwd: APP_DIR,
    env: {
      APP_TITLE: "verify:effect",
      APP_URL: url,
      OTEL_EXPORTER_OTLP_ENDPOINT: otlpEndpoint,
      PATH: process.env.PATH,
      PORT: String(port),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const exit = new AbortController();

  const finish = (reason: string) => {
    log.push(reason);
    exit.abort(new Error(reason));
  };

  child.once("error", (error) => {
    finish(`the app did not start: ${error.message}`);
  });
  child.once("close", (code, signal) => {
    finish(`the app exited with ${String(signal ?? code)}`);
  });

  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding("utf-8").on("data", (text: string) => {
      log.push(
        ...stripVTControlCharacters(text)
          .split("\n")
          .filter((line) => line !== "")
      );
    });
  }

  const kill = () => {
    child.kill("SIGKILL");
  };

  process.once("exit", kill);
  interrupted.addEventListener("abort", kill, { once: true });

  const askReadiness = async (signal: AbortSignal) => {
    try {
      const { status } = await fetch(`${url}/health/ready`, {
        signal: AbortSignal.any([
          signal,
          AbortSignal.timeout(ANSWER_LIMIT_MILLIS),
        ]),
      });

      return status;
    } catch {
      return NOT_READY;
    }
  };

  const pollUntilReady = async (signal: AbortSignal): Promise<void> => {
    const status = await askReadiness(signal);

    signal.throwIfAborted();

    if (status === NOT_READY) {
      await delay(POLL_MILLIS);
      await pollUntilReady(signal);
    }
  };

  const waitUntilReady = async () => {
    const limit = new AbortController();

    const timer = setTimeout(() => {
      limit.abort(
        new Error(
          `the Readiness Probe was not ready in ${String(START_LIMIT_MILLIS)} ms`
        )
      );
    }, START_LIMIT_MILLIS);

    try {
      await pollUntilReady(
        AbortSignal.any([interrupted, exit.signal, limit.signal])
      );
    } finally {
      clearTimeout(timer);
    }
  };

  const stop = async (): Promise<StopOutcome> => {
    if (exit.signal.aborted) {
      return "exited early";
    }

    const limit = setTimeout(kill, STOP_LIMIT_MILLIS);

    const closed = once(child, "close");

    child.kill("SIGTERM");
    await closed;
    clearTimeout(limit);
    process.off("exit", kill);

    return child.signalCode === "SIGKILL" ? "killed" : "stopped";
  };

  return { exited: exit.signal, log, stop, url, waitUntilReady };
};
