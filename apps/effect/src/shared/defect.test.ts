import { assert, describe, it } from "@effect/vitest";
import { Cause, Effect, Exit, Fiber, Logger, References, Schema } from "effect";

import type { ProcessEvents } from "./defect.ts";
import { processDefect, reportDefect } from "./defect.ts";

interface LogRecord {
  readonly annotations: Readonly<Record<string, unknown>>;
  readonly cause: Cause.Cause<unknown>;
  readonly level: string;
}

const collected = <A, E>(effect: Effect.Effect<A, E>) =>
  Effect.gen(function* collect() {
    const records: LogRecord[] = [];

    const collector = Logger.make((options) => {
      records.push({
        annotations: options.fiber.getRef(References.CurrentLogAnnotations),
        cause: options.cause,
        level: options.logLevel,
      });
    });

    yield* Effect.provide(effect, Logger.layer([collector]));

    return records;
  });

describe(reportDefect, () => {
  it.effect("sends a defect to the logger at the error level", () =>
    Effect.gen(function* died() {
      const records = yield* collected(
        reportDefect("server", Cause.die(new Error("boom")), { port: 3000 })
      );

      assert.strictEqual(records.length, 1);
      assert.strictEqual(records[0]?.level, "Error");
      assert.deepStrictEqual(records[0]?.annotations, {
        "defect.name": "server",
        port: 3000,
      });
      assert.isTrue(Cause.hasDies(records[0]?.cause ?? Cause.empty));
    })
  );

  it.effect("keeps the name when a detail has the same key", () =>
    Effect.gen(function* named() {
      const records = yield* collected(
        reportDefect("server", Cause.die("boom"), { "defect.name": "other" })
      );

      assert.strictEqual(records[0]?.annotations["defect.name"], "server");
    })
  );

  it.effect("drops an interruption", () =>
    Effect.gen(function* interrupted() {
      const records = yield* collected(
        reportDefect("server", Cause.interrupt())
      );

      assert.deepStrictEqual(records, []);
    })
  );

  it.effect.prop(
    "should always drop an expected failure",
    [Schema.String],
    ([message]) =>
      Effect.gen(function* failed() {
        const records = yield* collected(
          reportDefect("server", Cause.fail(new Error(message)))
        );

        assert.deepStrictEqual(records, []);
      })
  );
});

type Listener = Parameters<ProcessEvents["on"]>[1];

const makeEvents = () => {
  const listeners = new Map<string, Set<Listener>>();

  const of = (event: string) => listeners.get(event) ?? new Set<Listener>();

  return {
    count: (event: string) => of(event).size,
    emit: (event: string, defect: Error) => {
      for (const listener of of(event)) {
        listener(defect, Promise.resolve());
      }
    },
    off: (event: string, listener: Listener) => {
      of(event).delete(listener);
    },
    on: (event: string, listener: Listener) => {
      listeners.set(event, of(event).add(listener));
    },
  };
};

describe(processDefect, () => {
  it.effect("dies with the reason of an unhandled rejection", () =>
    Effect.gen(function* rejected() {
      const events = makeEvents();
      const reason = new Error("nobody awaited this");

      const fiber = yield* Effect.forkChild(processDefect(events));
      yield* Effect.yieldNow;
      events.emit("unhandledRejection", reason);

      const exit = yield* Fiber.await(fiber);

      assert.isTrue(Exit.isFailure(exit));
      assert.strictEqual(
        Exit.isFailure(exit) ? Cause.squash(exit.cause) : undefined,
        reason
      );
    })
  );

  it.effect("dies with an uncaught exception", () =>
    Effect.gen(function* thrown() {
      const events = makeEvents();
      const error = new Error("thrown in a timer");

      const fiber = yield* Effect.forkChild(processDefect(events));
      yield* Effect.yieldNow;
      events.emit("uncaughtException", error);

      const exit = yield* Fiber.await(fiber);

      assert.strictEqual(
        Exit.isFailure(exit) ? Cause.squash(exit.cause) : undefined,
        error
      );
    })
  );

  it.effect("stops the watch when it ends", () =>
    Effect.gen(function* stopped() {
      const events = makeEvents();

      const fiber = yield* Effect.forkChild(processDefect(events));
      yield* Effect.yieldNow;

      assert.strictEqual(events.count("unhandledRejection"), 1);
      assert.strictEqual(events.count("uncaughtException"), 1);

      yield* Fiber.interrupt(fiber);

      assert.strictEqual(events.count("unhandledRejection"), 0);
      assert.strictEqual(events.count("uncaughtException"), 0);
    })
  );
});
