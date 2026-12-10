import { afterAll, assert, describe, it } from "@effect/vitest";
import { ConfigProvider, Layer } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import type { DrainContext, WideEvent } from "evlog";

import { app } from "#app/http.ts";
import { wideEventLogger } from "#server/wide-events.ts";

const events: WideEvent[] = [];

const capture = (context: DrainContext) => {
  events.push(context.event);
};

const configProvider = ConfigProvider.layer(
  ConfigProvider.fromEnvRecord({
    APP_URL: "https://effect.be-monorepo.localhost/",
    WIDE_EVENT_INFO_SAMPLE_RATE: "0",
  })
);

const { dispose, handler } = HttpRouter.toWebHandler(
  app.pipe(
    Layer.provide([
      HttpServer.layerServices,
      wideEventLogger({ drain: capture, silent: true }),
    ]),
    Layer.provide(configProvider)
  ),
  { disableLogger: true }
);

describe("wide event sampling", () => {
  afterAll(async () => dispose());

  it("should drop a successful request and keep a refused one when the info rate is 0", async () => {
    await handler(new Request("http://localhost/openapi"));
    await handler(new Request("http://localhost/nope"));

    assert.deepStrictEqual(
      events.map(({ path, status }) => ({ path, status })),
      [{ path: "/nope", status: 404 }]
    );
  });
});
