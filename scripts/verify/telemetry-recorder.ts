import { once } from "node:events";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { buffer } from "node:stream/consumers";

import { Predicate } from "effect";

import { MAPLE_LOCAL, mapleUrlOf } from "./telemetry.ts";
import type { TelemetryExport } from "./telemetry.ts";

const MAPLE_TIMEOUT_MILLIS = 2000;

const isMapleRunning = async (): Promise<boolean> => {
  try {
    const response = await fetch(`${MAPLE_LOCAL}/health`, {
      signal: AbortSignal.timeout(MAPLE_TIMEOUT_MILLIS),
    });

    return response.ok;
  } catch {
    return false;
  }
};

const sendToMaple = async ({ body, contentType, path }: TelemetryExport) => {
  const url = mapleUrlOf(path);

  if (url === undefined) {
    console.warn(`verify: not an OTLP path, so Maple does not get it: ${path}`);

    return;
  }

  try {
    await fetch(url, {
      body: new Uint8Array(body),
      headers: { "content-type": contentType },
      method: "POST",
      signal: AbortSignal.timeout(MAPLE_TIMEOUT_MILLIS),
    });
  } catch (error) {
    console.warn(`verify: Maple did not take an export: ${String(error)}`);
  }
};

export const listenOnFreePort = async (server: Server): Promise<number> => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  const address = server.address();

  if (address === null || Predicate.isString(address)) {
    throw new Error("the server has no port");
  }

  return address.port;
};

export const startTelemetryRecorder = async () => {
  const isExportedToMaple = await isMapleRunning();
  const exports: TelemetryExport[] = [];
  const mapleExports: Promise<void>[] = [];

  const record = async (request: IncomingMessage) => {
    const received = {
      body: await buffer(request),
      contentType: request.headers["content-type"] ?? "",
      path: request.url ?? "/",
    };

    exports.push(received);

    if (isExportedToMaple) {
      mapleExports.push(sendToMaple(received));
    }
  };

  const answer = async (request: IncomingMessage, response: ServerResponse) => {
    try {
      await record(request);
      response.writeHead(200).end();
    } catch (error) {
      console.warn(`verify: an export was not recorded: ${String(error)}`);
      response.writeHead(500).end();
    }
  };

  const server = createServer((request, response) => {
    void answer(request, response);
  });

  const port = await listenOnFreePort(server);

  return {
    close: async () => {
      server.close();
      server.closeAllConnections();
      await Promise.all(mapleExports);
    },
    endpoint: `http://127.0.0.1:${String(port)}`,
    exports,
    isExportedToMaple,
  };
};
