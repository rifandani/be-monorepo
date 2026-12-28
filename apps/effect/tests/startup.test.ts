import { createServer } from "node:http";
import { inspect } from "node:util";

import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import { assert, describe, it } from "@effect/vitest";
import { Cause, ConfigProvider, Effect, Exit, Layer } from "effect";

import { main } from "#app/main.ts";
import { PORT } from "#shared/config.ts";

const SECRET = "s3cr3t-ingest-key";

const start = (env: Record<string, string>) =>
  Layer.build(
    main(NodeHttpServer.layerConfig(createServer, { port: PORT }))
  ).pipe(
    Effect.scoped,
    Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnvRecord(env))),
    Effect.exit
  );

const namesOf = <A, E>(exit: Exit.Exit<A, E>) => {
  const message = Exit.isFailure(exit) ? Cause.pretty(exit.cause) : "";

  const names = message.match(/(?<=at \[")\w+(?="\])/gu) ?? [];

  return [...new Set(names)].toSorted();
};

describe("start of the app", () => {
  it.live("names each required setting when there are no settings", () =>
    Effect.gen(function* noSettings() {
      const exit = yield* start({});

      assert.deepStrictEqual(namesOf(exit), [
        "APP_TITLE",
        "APP_URL",
        "OTEL_EXPORTER_OTLP_ENDPOINT",
      ]);
    })
  );

  it.live("names a missing setting and an invalid setting together", () =>
    Effect.gen(function* missingAndInvalid() {
      const exit = yield* start({
        APP_URL: "https://effect.be-monorepo.localhost/",
        OTEL_EXPORTER_OTLP_ENDPOINT: "http://127.0.0.1:9",
        PORT: "not a port",
      });

      assert.deepStrictEqual(namesOf(exit), ["APP_TITLE", "PORT"]);
    })
  );

  it.live("names an invalid PORTLESS_URL, also when APP_URL is correct", () =>
    Effect.gen(function* invalidPortless() {
      const exit = yield* start({
        APP_TITLE: "effect",
        APP_URL: "https://effect.be-monorepo.localhost/",
        OTEL_EXPORTER_OTLP_ENDPOINT: "not a url",
        PORTLESS_URL: "not a url",
      });

      assert.deepStrictEqual(namesOf(exit), [
        "OTEL_EXPORTER_OTLP_ENDPOINT",
        "PORTLESS_URL",
      ]);
    })
  );

  it.live("names each invalid setting, also one that has a default", () =>
    Effect.gen(function* allInvalid() {
      const exit = yield* start({
        APP_TITLE: "",
        APP_URL: "not a url",
        MAX_IN_FLIGHT_PROBES: "0",
        MAX_IN_FLIGHT_REQUESTS: "-1",
        OTEL_EXPORTER_OTLP_ENDPOINT: "not a url",
        OTEL_EXPORTER_OTLP_HEADERS: SECRET,
        PORT: "0",
      });

      assert.deepStrictEqual(namesOf(exit), [
        "APP_TITLE",
        "APP_URL",
        "MAX_IN_FLIGHT_PROBES",
        "MAX_IN_FLIGHT_REQUESTS",
        "OTEL_EXPORTER_OTLP_ENDPOINT",
        "OTEL_EXPORTER_OTLP_HEADERS",
        "PORT",
      ]);
    })
  );

  it.live("never shows the value of an invalid secret setting", () =>
    Effect.gen(function* secretHidden() {
      const exit = yield* start({ OTEL_EXPORTER_OTLP_HEADERS: SECRET });

      assert.include(namesOf(exit), "OTEL_EXPORTER_OTLP_HEADERS");
      assert.notInclude(
        inspect(exit, { depth: null, showHidden: true }),
        SECRET
      );
      assert.notInclude(JSON.stringify(exit), SECRET);
    })
  );
});
