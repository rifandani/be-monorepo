import { assert, describe, it } from "@effect/vitest";
import { Effect, Logger, Metric, References } from "effect";

import { Unhealthy } from "./schema.ts";
import {
  Health,
  READINESS_CHECKS,
  probeAttributes,
  probeResult,
} from "./service.ts";

const withRegistry = <A, E>(effect: Effect.Effect<A, E>) =>
  Effect.provideService(effect, Metric.MetricRegistry, new Map());

const passing = (name: string) => ({ name, verify: Effect.void });

const failing = (name: string) => ({
  name,
  verify: Effect.fail(new Error(`${name} is down`)),
});

const logsOf = <A, E>(effect: Effect.Effect<A, E>) =>
  Effect.gen(function* logs() {
    const records: {
      readonly annotations: Readonly<Record<string, unknown>>;
      readonly level: string;
    }[] = [];

    const collector = Logger.make((options) => {
      records.push({
        annotations: options.fiber.getRef(References.CurrentLogAnnotations),
        level: options.logLevel,
      });
    });

    yield* Effect.provide(Effect.exit(effect), Logger.layer([collector]));

    return records;
  });

describe("startup probe", () => {
  it.effect("reports ok with no checks", () =>
    Effect.map(withRegistry(Health.make([]).startup()), (report) => {
      assert.deepStrictEqual(report, { checks: [], status: "ok" });
    })
  );

  it.effect("reports ok even when a readiness check would fail", () =>
    Effect.map(
      withRegistry(Health.make([failing("db")]).startup()),
      (report) => {
        assert.deepStrictEqual(report, { checks: [], status: "ok" });
      }
    )
  );
});

describe("liveness probe", () => {
  it.effect("reports ok with no checks", () =>
    Effect.map(withRegistry(Health.make([]).live()), (report) => {
      assert.deepStrictEqual(report, { checks: [], status: "ok" });
    })
  );

  it.effect("reports ok even when a readiness check would fail", () =>
    Effect.map(withRegistry(Health.make([failing("db")]).live()), (report) => {
      assert.deepStrictEqual(report, { checks: [], status: "ok" });
    })
  );
});

describe("readiness probe", () => {
  it.effect("reports ok when there is nothing to check", () =>
    Effect.map(withRegistry(Health.make([]).ready()), (report) => {
      assert.deepStrictEqual(report, { checks: [], status: "ok" });
    })
  );

  it.effect("lists a check that passed", () =>
    Effect.map(withRegistry(Health.make([passing("db")]).ready()), (report) => {
      assert.deepStrictEqual(report, {
        checks: [{ name: "db", status: "pass" }],
        status: "ok",
      });
    })
  );

  it.effect("fails with Unhealthy when a check fails", () =>
    Effect.map(
      withRegistry(Effect.flip(Health.make([failing("db")]).ready())),
      (error) => {
        assert.isTrue(error instanceof Unhealthy);
        assert.strictEqual(error.status, "unhealthy");
        assert.deepStrictEqual(error.checks, [{ name: "db", status: "fail" }]);
      }
    )
  );

  it.effect("reports every check, passed and failed", () =>
    Effect.map(
      withRegistry(
        Effect.flip(
          Health.make([
            passing("db"),
            failing("cache"),
            failing("queue"),
          ]).ready()
        )
      ),
      (error) => {
        assert.deepStrictEqual(error.checks, [
          { name: "db", status: "pass" },
          { name: "cache", status: "fail" },
          { name: "queue", status: "fail" },
        ]);
      }
    )
  );

  it.effect("treats a check that dies as a check that failed", () =>
    Effect.map(
      withRegistry(
        Effect.flip(
          Health.make([
            {
              name: "db",
              verify: Effect.die(new Error("client blew up")),
            },
          ]).ready()
        )
      ),
      (error) => {
        assert.deepStrictEqual(error.checks, [{ name: "db", status: "fail" }]);
      }
    )
  );
});

describe("a failed readiness check", () => {
  it.effect("reports a check that dies as a defect", () =>
    Effect.map(
      logsOf(
        withRegistry(
          Health.make([
            { name: "db", verify: Effect.die(new Error("client blew up")) },
          ]).ready()
        )
      ),
      (records) => {
        assert.deepStrictEqual(records, [
          {
            annotations: { check: "db", "defect.name": "readiness-check" },
            level: "Error",
          },
        ]);
      }
    )
  );

  it.effect("logs a check that fails as an infrastructure fault", () =>
    Effect.map(
      logsOf(withRegistry(Health.make([failing("db")]).ready())),
      (records) => {
        assert.deepStrictEqual(records, [{ annotations: {}, level: "Warn" }]);
      }
    )
  );
});

describe(probeAttributes, () => {
  it("states the probe before the outcome", () => {
    assert.deepStrictEqual(
      Object.entries(probeAttributes({ outcome: "ok", probe: "ready" })),
      [
        ["probe", "ready"],
        ["outcome", "ok"],
      ]
    );
  });
});

describe("probe metric", () => {
  it.effect("counts a readiness success and a readiness failure apart", () =>
    Effect.map(
      withRegistry(
        Effect.gen(function* probe() {
          yield* Health.make([]).ready();
          yield* Effect.ignore(Health.make([failing("db")]).ready());

          return [
            yield* Metric.value(
              Metric.withAttributes(
                probeResult,
                probeAttributes({ outcome: "ok", probe: "ready" })
              )
            ),
            yield* Metric.value(
              Metric.withAttributes(
                probeResult,
                probeAttributes({ outcome: "unhealthy", probe: "ready" })
              )
            ),
          ] as const;
        })
      ),
      ([ok, unhealthy]) => {
        assert.strictEqual(ok.count, 1);
        assert.strictEqual(unhealthy.count, 1);
      }
    )
  );

  it.effect(
    "counts the startup and liveness probes under their own names",
    () =>
      Effect.map(
        withRegistry(
          Effect.gen(function* probe() {
            yield* Health.make([]).startup();
            yield* Health.make([]).live();

            return [
              yield* Metric.value(
                Metric.withAttributes(
                  probeResult,
                  probeAttributes({ outcome: "ok", probe: "startup" })
                )
              ),
              yield* Metric.value(
                Metric.withAttributes(
                  probeResult,
                  probeAttributes({ outcome: "ok", probe: "live" })
                )
              ),
            ] as const;
          })
        ),
        ([startup, live]) => {
          assert.strictEqual(startup.count, 1);
          assert.strictEqual(live.count, 1);
        }
      )
  );
});

describe("this app's checks", () => {
  it("has none", () => {
    assert.deepStrictEqual(READINESS_CHECKS, []);
  });
});
