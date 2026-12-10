import { assert, describe, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";

import { readWideEventConfig } from "./wide-events.ts";

const withEnv =
  (env: Record<string, string>) =>
  <A, E>(effect: Effect.Effect<A, E>) =>
    Effect.provide(
      effect,
      ConfigProvider.layer(ConfigProvider.fromEnvRecord(env))
    );

describe(readWideEventConfig, () => {
  it.effect("should keep every info event when NODE_ENV is not set", () =>
    Effect.gen(function* noEnvironment() {
      const config = yield* readWideEventConfig().pipe(withEnv({}));

      assert.strictEqual(config.sampling.rates.info, 100);
    })
  );

  it.effect("should keep every info event in development", () =>
    Effect.gen(function* development() {
      const config = yield* readWideEventConfig().pipe(
        withEnv({ NODE_ENV: "development" })
      );

      assert.strictEqual(config.sampling.rates.info, 100);
    })
  );

  it.effect("should keep 10% of info events in production", () =>
    Effect.gen(function* production() {
      const config = yield* readWideEventConfig().pipe(
        withEnv({ NODE_ENV: "production" })
      );

      assert.strictEqual(config.sampling.rates.info, 10);
    })
  );

  it.effect("should always keep a failed or a slow request", () =>
    Effect.gen(function* keepRules() {
      const config = yield* readWideEventConfig().pipe(
        withEnv({ NODE_ENV: "production" })
      );

      assert.deepStrictEqual(config.sampling.keep, [
        { status: 400 },
        { duration: 2000 },
      ]);
    })
  );
});
