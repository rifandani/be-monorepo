import { afterAll, assert, describe, it } from "@effect/vitest";
import { ConfigProvider, Layer } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import type { DrainContext, WideEvent } from "evlog";

import { app } from "#app/http.ts";
import { wideEventLogger } from "#server/wide-events.ts";

const SUCCESSFUL_REQUESTS = 50;

const events: WideEvent[] = [];

const capture = (context: DrainContext) => {
  events.push(context.event);
};

const configProvider = ConfigProvider.layer(
  ConfigProvider.fromEnvRecord({
    APP_URL: "https://effect.be-monorepo.localhost/",
    NODE_ENV: "production",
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

  it("should drop successful requests in production and keep every refused one", async () => {
    await Promise.all(
      Array.from({ length: SUCCESSFUL_REQUESTS }, async () =>
        handler(new Request("http://localhost/openapi"))
      )
    );
    await handler(new Request("http://localhost/nope"));

    const kept = events.map(({ path, status }) => ({ path, status }));

    assert.deepInclude(kept, { path: "/nope", status: 404 });
    assert.isBelow(
      kept.filter(({ path }) => path === "/openapi").length,
      SUCCESSFUL_REQUESTS
    );
  });
});
