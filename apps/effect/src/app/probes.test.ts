import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import type { HttpServerRequest } from "effect/http";
import { HttpMiddleware } from "effect/http";

import { LIVE_PATH, READY_PATH, STARTUP_PATH } from "#features/health/api.ts";

import { matchesUntracedProbe, tracerDisabledForProbes } from "./probes.ts";

describe(matchesUntracedProbe, () => {
  it("drops the span for the startup and liveness probes", () => {
    assert.isTrue(matchesUntracedProbe(STARTUP_PATH));
    assert.isTrue(matchesUntracedProbe(LIVE_PATH));
  });

  it("drops the span for each form of the path that the router accepts", () => {
    assert.isTrue(matchesUntracedProbe(`${LIVE_PATH}/?verbose=1`));
    assert.isTrue(matchesUntracedProbe(LIVE_PATH.toUpperCase()));
  });

  it("keeps the span for the readiness probe", () => {
    assert.isFalse(matchesUntracedProbe(READY_PATH));
  });

  it("keeps the span for everything else", () => {
    assert.isFalse(matchesUntracedProbe("/openapi"));
  });
});

const request = (url: string) =>
  ({ url }) as HttpServerRequest.HttpServerRequest;

const isDisabled = (url: string) =>
  Effect.provide(
    Effect.map(HttpMiddleware.TracerDisabledWhen, (disabled) =>
      disabled(request(url))
    ),
    tracerDisabledForProbes
  );

describe("the tracer-disabled layer", () => {
  it.effect("disables the tracer for the startup and liveness probes", () =>
    Effect.gen(function* probes() {
      const startup = yield* isDisabled(STARTUP_PATH);
      const live = yield* isDisabled(LIVE_PATH);

      assert.isTrue(startup);
      assert.isTrue(live);
    })
  );

  it.effect("leaves the tracer on for the readiness probe", () =>
    Effect.gen(function* readiness() {
      const ready = yield* isDisabled(READY_PATH);

      assert.isFalse(ready);
    })
  );

  it.effect("leaves the tracer on for ordinary traffic", () =>
    Effect.gen(function* ordinary() {
      const openapi = yield* isDisabled("/openapi");

      assert.isFalse(openapi);
    })
  );
});
