import type { Layer as LayerType, Cause } from "effect";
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
import { processDefect, reportDefect } from "#shared/defect.ts";

import { app } from "./http.ts";
import { tracerDisabledForProbes } from "./probes.ts";

const banner = Effect.gen(function* banner() {
  const { title, url } = yield* readAll({ title: APP_TITLE, url: APP_URL });

  yield* Effect.log(`${title} is reachable at ${url.toString()}`);
});

const settingsCheck = Layer.effectDiscard(readAll(STARTUP_SETTINGS));

const telemetry = Layer.mergeAll(
  observability,
  wideEventExport,
  loggerLayer().pipe(Layer.provide(observability))
).pipe(Layer.provide([OtlpSerialization.layerProtobuf, FetchHttpClient.layer]));

const server = <A, E, R>(platform: LayerType.Layer<A, E, R>) =>
  HttpRouter.serve(app, {
    disableLogger: true,
    routerConfig: ROUTER_CONFIG,
  }).pipe(
    Layer.provide(platform),
    Layer.provide(tracerDisabledForProbes),
    Layer.merge(Layer.effectDiscard(banner))
  );

export const main = <A, E, R>(platform: LayerType.Layer<A, E, R>) =>
  Layer.provide(server(platform), telemetry).pipe(Layer.provide(settingsCheck));

const reportServerDefect = (cause: Cause.Cause<unknown>) =>
  reportDefect("server", cause);

export const launch = <A, E, R>(platform: LayerType.Layer<A, E, R>) =>
  Layer.launch(server(platform)).pipe(
    Effect.raceFirst(processDefect(process)),
    Effect.tapCause(reportServerDefect),
    Effect.provide(telemetry),
    Effect.provide(settingsCheck)
  );
