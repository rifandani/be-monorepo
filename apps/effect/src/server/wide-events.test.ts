import { assert, describe, it } from "@effect/vitest";
import { ConfigProvider, Effect, Exit } from "effect";

import { readWideEventConfig } from "./wide-events.ts";

const withEnv =
  (env: Record<string, string>) =>
  <A, E>(effect: Effect.Effect<A, E>) =>
    Effect.provide(
      effect,
      ConfigProvider.layer(ConfigProvider.fromEnvRecord(env))
    );

describe(readWideEventConfig, () => {
  it.effect("should keep every info event when no rate is set", () =>
    Effect.gen(function* defaultRate() {
      const config = yield* readWideEventConfig().pipe(withEnv({}));

      assert.strictEqual(config.sampling?.rates?.info, 100);
    })
  );

  it.effect("should read the info rate from the environment", () =>
    Effect.gen(function* setRate() {
      const config = yield* readWideEventConfig().pipe(
        withEnv({ WIDE_EVENT_INFO_SAMPLE_RATE: "10" })
      );

      assert.strictEqual(config.sampling?.rates?.info, 10);
    })
  );

  it.effect("should accept the bounds 0 and 100", () =>
    Effect.gen(function* bounds() {
      const lowest = yield* readWideEventConfig().pipe(
        withEnv({ WIDE_EVENT_INFO_SAMPLE_RATE: "0" })
      );

      const highest = yield* readWideEventConfig().pipe(
        withEnv({ WIDE_EVENT_INFO_SAMPLE_RATE: "100" })
      );

      assert.deepStrictEqual(
        [lowest.sampling.rates.info, highest.sampling.rates.info],
        [0, 100]
      );
    })
  );

  it.effect("should always keep a failed or a slow request", () =>
    Effect.gen(function* keepRules() {
      const config = yield* readWideEventConfig().pipe(withEnv({}));

      assert.deepStrictEqual(config.sampling?.keep, [
        { status: 400 },
        { duration: 2000 },
      ]);
    })
  );

  it.effect("should refuse a rate of 101 at startup", () =>
    Effect.gen(function* tooHigh() {
      const exit = yield* Effect.exit(
        readWideEventConfig().pipe(
          withEnv({ WIDE_EVENT_INFO_SAMPLE_RATE: "101" })
        )
      );

      assert.isTrue(Exit.isFailure(exit));
    })
  );

  it.effect("should refuse a rate of -1 at startup", () =>
    Effect.gen(function* tooLow() {
      const exit = yield* Effect.exit(
        readWideEventConfig().pipe(
          withEnv({ WIDE_EVENT_INFO_SAMPLE_RATE: "-1" })
        )
      );

      assert.isTrue(Exit.isFailure(exit));
    })
  );
});
