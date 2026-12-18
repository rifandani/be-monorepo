import { promisify } from "node:util";

import { serve } from "@hono/node-server";
import { log } from "evlog";

import { shutdownObservability } from "#server/instrumentation.ts";
import {
  reportDefect,
  reportProcessDefects,
} from "#server/observability/defect.ts";
import { ENV } from "#shared/constants/env.ts";
import { messageOf } from "#shared/utils/message-of.ts";

import { app } from "./app.ts";

const server = serve({ fetch: app.fetch, port: ENV.PORT }, (info) => {
  log.info(
    "node-server",
    `Started development server: http://localhost:${info.port}`
  );
});

const closeServer = promisify((done: (error?: Error) => void) => {
  server.close(done);
});

let isShuttingDown = false;

const shutdown = async (exitCode: number) => {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;

  let closeCode = exitCode;

  try {
    await closeServer();
  } catch (error: unknown) {
    reportDefect("node-server.close", error);
    closeCode = 1;
  }

  await shutdownObservability();
  process.exit(closeCode);
};

const exitAfterFailedShutdown = (cause: unknown) => {
  log.error("node-server", messageOf(cause));
  process.exit(1);
};

const stopWith = (exitCode: number) => () => {
  void shutdown(exitCode).catch(exitAfterFailedShutdown);
};

reportProcessDefects(process, stopWith(1));

process.on("SIGINT", stopWith(0));

process.on("SIGTERM", stopWith(0));
