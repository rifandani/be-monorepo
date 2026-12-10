import { afterAll, assert, beforeEach, describe, it } from "@effect/vitest";
import { ConfigProvider, Effect, Layer, Schema } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import type { DrainContext, WideEvent } from "evlog";
import { initLoggerLayer } from "evlog/effect";

import { app } from "#app/http.ts";
import { PROBES } from "#features/health/api.ts";

const events: WideEvent[] = [];

const FailedEvent = Schema.Struct({
  error: Schema.Struct({ message: Schema.String }),
});

const errorMessageOf = (event: WideEvent): string =>
  Schema.decodeUnknownSync(FailedEvent)(event).error.message;

const UserAgentEvent = Schema.Struct({
  userAgent: Schema.Struct({ raw: Schema.String }),
});

const userAgentOf = (event: WideEvent): string =>
  Schema.decodeUnknownSync(UserAgentEvent)(event).userAgent.raw;

const capture = (context: DrainContext) => {
  events.push(context.event);
};

const configProvider = ConfigProvider.layer(
  ConfigProvider.fromEnvRecord({
    APP_URL: "https://effect.be-monorepo.localhost/",
  })
);

const failingRoutes = Layer.mergeAll(
  HttpRouter.add("GET", "/die", Effect.die(new Error("connect ECONNREFUSED"))),
  HttpRouter.add("GET", "/interrupt", Effect.interrupt)
);

const { dispose, handler } = HttpRouter.toWebHandler(
  Layer.mergeAll(app, failingRoutes).pipe(
    Layer.provide([
      HttpServer.layerServices,
      configProvider,
      initLoggerLayer({ drain: capture, silent: true }),
    ])
  ),
  { disableLogger: true }
);

describe("wide events", () => {
  beforeEach(() => {
    events.length = 0;
  });

  afterAll(async () => dispose());

  it("should emit one event with the method, the path and the status of a request", async () => {
    const request = new Request("http://localhost/openapi");

    await handler(request);

    assert.deepStrictEqual(
      events.map(({ method, path, status }) => ({ method, path, status })),
      [{ method: "GET", path: "/openapi", status: 200 }]
    );
  });

  it("should give the event the request id that the response header carries", async () => {
    const request = new Request("http://localhost/openapi");

    const response = await handler(request);

    assert.deepStrictEqual(
      events.map((event) => event.requestId),
      [response.headers.get("x-request-id")]
    );
  });

  it("should give a failed request the level of its failure class", async () => {
    const paths = ["/nope", "/interrupt", "/die"];

    await Promise.all(
      paths.map(async (path) => handler(new Request(`http://localhost${path}`)))
    );

    assert.deepStrictEqual(
      events
        .map(({ level, status }) => ({ level, status }))
        .toSorted((left, right) => Number(left.status) - Number(right.status)),
      [
        { level: "info", status: 404 },
        { level: "error", status: 500 },
        { level: "warn", status: 503 },
      ]
    );
  });

  it("should keep the error of a failed request in its one event", async () => {
    const request = new Request("http://localhost/die");

    await handler(request);

    assert.deepStrictEqual(
      events.map((event) => errorMessageOf(event)),
      ["connect ECONNREFUSED"]
    );
  });

  it("should give the event the user agent of the request", async () => {
    const request = new Request("http://localhost/openapi", {
      headers: { "user-agent": "curl/8.7.1" },
    });

    await handler(request);

    assert.deepStrictEqual(
      events.map((event) => userAgentOf(event)),
      ["curl/8.7.1"]
    );
  });

  it("should emit no event for a probe", async () => {
    const probePaths = Object.values(PROBES).map((probe) => probe.path);

    await Promise.all(
      probePaths.map(async (path) =>
        handler(new Request(`http://localhost${path}`))
      )
    );

    await handler(new Request("http://localhost/openapi"));

    assert.deepStrictEqual(
      events.map((event) => event.path),
      ["/openapi"]
    );
  });
});
