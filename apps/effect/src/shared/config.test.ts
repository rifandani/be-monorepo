import { inspect } from "node:util";

import { assert, describe, it } from "@effect/vitest";
import { Cause, Config, ConfigProvider, Effect, Exit, Redacted } from "effect";

import * as settings from "./config.ts";
import {
  APP_URL,
  MAX_IN_FLIGHT_PROBES,
  MAX_IN_FLIGHT_REQUESTS,
  OTEL_EXPORTER_OTLP_ENDPOINT,
  OTEL_EXPORTER_OTLP_HEADERS,
  readAll,
  STARTUP_SETTINGS,
} from "./config.ts";
import { toHeaderRecord } from "./otlp-headers.ts";

const withEnv =
  (env: Record<string, string>) =>
  <A, E>(effect: Effect.Effect<A, E>) =>
    Effect.provide(
      effect,
      ConfigProvider.layer(ConfigProvider.fromEnvRecord(env))
    );

const failureMessages = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.isFailure(exit)
    ? exit.cause.reasons
        .filter(Cause.isFailReason)
        .map(({ error }) => String(error))
    : [];

describe(readAll, () => {
  it.effect("reports both wrong variables in one run", () =>
    Effect.gen(function* twoWrong() {
      const exit = yield* Effect.exit(
        readAll({
          OTEL_EXPORTER_OTLP_ENDPOINT,
          OTEL_EXPORTER_OTLP_HEADERS,
        }).pipe(
          withEnv({
            OTEL_EXPORTER_OTLP_ENDPOINT: "not a url",
            OTEL_EXPORTER_OTLP_HEADERS: "Authorization",
          })
        )
      );

      const messages = failureMessages(exit);

      assert.lengthOf(messages, 2);
      assert.isTrue(
        messages.some((message) =>
          message.includes("OTEL_EXPORTER_OTLP_ENDPOINT")
        )
      );
      assert.isTrue(
        messages.some((message) =>
          message.includes("OTEL_EXPORTER_OTLP_HEADERS")
        )
      );
    })
  );

  it.effect("reports both wrong capacities in one run", () =>
    Effect.gen(function* twoCapacities() {
      const exit = yield* Effect.exit(
        readAll({ MAX_IN_FLIGHT_PROBES, MAX_IN_FLIGHT_REQUESTS }).pipe(
          withEnv({ MAX_IN_FLIGHT_PROBES: "0", MAX_IN_FLIGHT_REQUESTS: "-1" })
        )
      );

      assert.lengthOf(failureMessages(exit), 2);
    })
  );

  it.effect("reads every value when all are valid", () =>
    Effect.gen(function* allValid() {
      const values = yield* readAll({
        MAX_IN_FLIGHT_PROBES,
        MAX_IN_FLIGHT_REQUESTS,
      }).pipe(withEnv({ MAX_IN_FLIGHT_PROBES: "4" }));

      assert.deepStrictEqual(values, {
        MAX_IN_FLIGHT_PROBES: 4,
        MAX_IN_FLIGHT_REQUESTS: 256,
      });
    })
  );
});

describe("the app URL", () => {
  it.effect("should read PORTLESS_URL before APP_URL", () =>
    Effect.gen(function* portless() {
      const { url } = yield* readAll({ url: APP_URL }).pipe(
        withEnv({
          APP_URL: "https://app.localhost",
          PORTLESS_URL: "https://portless.localhost",
        })
      );

      assert.strictEqual(url.origin, "https://portless.localhost");
    })
  );

  it.effect("should read APP_URL when PORTLESS_URL is absent", () =>
    Effect.gen(function* fallback() {
      const { url } = yield* readAll({ url: APP_URL }).pipe(
        withEnv({ APP_URL: "https://app.localhost" })
      );

      assert.strictEqual(url.origin, "https://app.localhost");
    })
  );

  it.effect("should name an invalid PORTLESS_URL", () =>
    Effect.gen(function* invalid() {
      const exit = yield* Effect.exit(
        readAll({ url: APP_URL }).pipe(
          withEnv({
            APP_URL: "https://app.localhost",
            PORTLESS_URL: "not a url",
          })
        )
      );

      const messages = failureMessages(exit);

      assert.lengthOf(messages, 1);
      assert.include(messages[0], "PORTLESS_URL");
    })
  );
});

describe("the startup settings", () => {
  it("should include each setting that the config module exports", () => {
    const exported = Object.entries(settings).filter(([, value]) =>
      Config.isConfig(value)
    );

    assert.deepStrictEqual(
      { ...STARTUP_SETTINGS },
      Object.fromEntries(exported)
    );
  });
});

describe("the OTLP headers config", () => {
  it.effect("should send no headers when the value is not set", () =>
    Effect.gen(function* notSet() {
      const { headers } = yield* readAll({
        headers: OTEL_EXPORTER_OTLP_HEADERS,
      }).pipe(withEnv({}));

      assert.deepStrictEqual(toHeaderRecord(Redacted.value(headers)), {});
    })
  );

  it.effect("should never show the ingest key when the value is printed", () =>
    Effect.gen(function* hidden() {
      const { headers } = yield* readAll({
        headers: OTEL_EXPORTER_OTLP_HEADERS,
      }).pipe(
        withEnv({ OTEL_EXPORTER_OTLP_HEADERS: "Authorization=Bearer%20abc123" })
      );

      assert.notInclude(inspect(headers), "abc123");
      assert.notInclude(JSON.stringify(headers), "abc123");
    })
  );
});
