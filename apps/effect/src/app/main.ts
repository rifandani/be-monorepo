import type { Layer as LayerType } from "effect";
import { Effect, Layer } from "effect";
import { FetchHttpClient, HttpRouter } from "effect/http";
import { OtlpSerialization } from "effect/observability";
import { loggerLayer } from "evlog/effect";

import { observability, wideEventExport } from "#server/observability.ts";
import { ROUTER_CONFIG } from "#server/route-match.ts";
import {
  APP_TITLE,
  APP_URL,
  readAll,
  STARTUP_SETTINGS,
} from "#shared/config.ts";

import { app } from "./http.ts";
import { tracerDisabledForProbes } from "./probes.ts";

const banner = Effect.gen(function* banner() {
  const { title, url } = yield* readAll({ title: APP_TITLE, url: APP_URL });

  yield* Effect.log(`${title} is reachable at ${url.toString()}`);
});

const settingsCheck = Layer.effectDiscard(readAll(STARTUP_SETTINGS));

export const main = <A, E, R>(platform: LayerType.Layer<A, E, R>) =>
  Layer.provide(
    HttpRouter.serve(app, {
      disableLogger: true,
      routerConfig: ROUTER_CONFIG,
    }).pipe(
      Layer.provide(platform),
      Layer.provide(tracerDisabledForProbes),
      Layer.merge(Layer.effectDiscard(banner))
    ),
    Layer.mergeAll(
      observability,
      wideEventExport,
      loggerLayer().pipe(Layer.provide(observability))
    ).pipe(
      Layer.provide([OtlpSerialization.layerProtobuf, FetchHttpClient.layer])
    )
  ).pipe(Layer.provide(settingsCheck));
