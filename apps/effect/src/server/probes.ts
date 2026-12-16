import { Effect, Layer } from "effect";
import type { FindMyWay } from "effect/http";
import { HttpMiddleware, HttpRouter, HttpServerRequest } from "effect/http";

import { matchRoutes } from "./route-match.ts";

interface ProbePolicyInput {
  readonly path: FindMyWay.PathInput;
  readonly traced: boolean;
}

export const makeProbePolicy = (probes: readonly ProbePolicyInput[]) => {
  const matchesProbe = matchRoutes(probes.map((probe) => probe.path));

  const matchesUntracedProbe = matchRoutes(
    probes.flatMap((probe) => (probe.traced ? [] : [probe.path]))
  );

  const quietProbes = HttpRouter.middleware(
    (httpEffect) => {
      const quiet = HttpMiddleware.withLoggerDisabled(httpEffect);
      const quietAndUntraced = Effect.withTracerEnabled(quiet, false);

      return Effect.flatMap(HttpServerRequest.HttpServerRequest, (request) => {
        if (matchesUntracedProbe(request.url)) {
          return quietAndUntraced;
        }

        return matchesProbe(request.url) ? quiet : httpEffect;
      });
    },
    { global: true }
  );

  const tracerDisabledForProbes: Layer.Layer<never> = Layer.succeed(
    HttpMiddleware.TracerDisabledWhen
  )((request) => matchesUntracedProbe(request.url));

  return {
    matchesProbe,
    matchesUntracedProbe,
    quietProbes,
    tracerDisabledForProbes,
  };
};
