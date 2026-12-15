import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { ConfigProvider, Effect, Layer, Runtime } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { TestConsole } from "effect/testing";

import { runCliWith } from "#app/cli.ts";
import { appWith } from "#app/http.ts";
import { READY_PATH } from "#features/health/api.ts";
import { Health } from "#features/health/service.ts";

const ORIGIN = "https://effect.be-monorepo.localhost";

const PASSING = Health.make([{ name: "db", verify: Effect.void }]);

const FAILING = Health.make([
  { name: "db", verify: Effect.fail(new Error("private cause")) },
]);

const httpReadyBody = (health: Health["Service"]) =>
  Effect.acquireRelease(
    Effect.sync(() =>
      HttpRouter.toWebHandler(
        appWith({}, Layer.succeed(Health)(health)).pipe(
          Layer.provide([
            HttpServer.layerServices,
            ConfigProvider.layer(
              ConfigProvider.fromEnvRecord({ APP_URL: `${ORIGIN}/` })
            ),
          ])
        ),
        { disableLogger: true }
      )
    ),
    (web) => Effect.promise(async () => web.dispose())
  ).pipe(
    Effect.flatMap((web) =>
      Effect.promise(async () => {
        const response = await web.handler(
          new Request(`${ORIGIN}${READY_PATH}`)
        );

        return response.text();
      })
    )
  );

const runCommand = (health: Health["Service"], args: readonly string[]) =>
  Effect.gen(function* runAndCollect() {
    const exit = yield* Effect.exit(runCliWith(args));
    const stdout = yield* TestConsole.logLines;
    const stderr = yield* TestConsole.errorLines;
    let exitCode = -1;

    Runtime.defaultTeardown(exit, (code) => {
      exitCode = code;
    });

    return { exitCode, stderr, stdout };
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        Layer.succeed(Health)(health),
        NodeServices.layer,
        TestConsole.layer
      )
    )
  );

describe("health ready command", () => {
  it.effect("should print the Health Report and exit with 0 when ready", () =>
    Effect.gen(function* ready() {
      const result = yield* runCommand(PASSING, ["health", "ready"]);

      assert.strictEqual(result.exitCode, 0);
      assert.deepStrictEqual(result.stdout, [
        '{"status":"ok","checks":[{"name":"db","status":"pass"}]}',
      ]);
    })
  );

  it.effect(
    "should print the encoded Unhealthy and exit with 1 when a check fails",
    () =>
      Effect.gen(function* unhealthy() {
        const result = yield* runCommand(FAILING, ["health", "ready"]);

        assert.strictEqual(result.exitCode, 1);
        assert.deepStrictEqual(result.stdout, [
          '{"_tag":"Unhealthy","status":"unhealthy","checks":[{"name":"db","status":"fail"}]}',
        ]);
      })
  );

  it.effect("should log a failed check to stderr, not stdout", () =>
    Effect.gen(function* stderr() {
      const result = yield* runCommand(FAILING, ["health", "ready"]);

      assert.include(result.stderr.join("\n"), "Readiness check db failed");
    })
  );

  it.effect.each(["startup", "live"])(
    "should have no health %s command, so it exits with 1",
    (probe) =>
      Effect.gen(function* noProbe() {
        const result = yield* runCommand(PASSING, ["health", probe]);

        assert.strictEqual(result.exitCode, 1);
      })
  );

  it.effect.each([
    { name: "ready", health: PASSING },
    { name: "unhealthy", health: FAILING },
  ])("should print the same body as HTTP when $name", ({ health }) =>
    Effect.gen(function* parity() {
      const result = yield* runCommand(health, ["health", "ready"]);
      const body = yield* httpReadyBody(health);

      assert.deepStrictEqual(result.stdout, [body]);
    })
  );
});
