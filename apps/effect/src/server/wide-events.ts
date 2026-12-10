import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerRequest } from "effect/http";
import type { EnrichContext, LoggerConfig } from "evlog";
import { evlog, initLoggerLayer } from "evlog/effect";
import {
  createRequestSizeEnricher,
  createUserAgentEnricher,
} from "evlog/enrichers";

import { NODE_ENV } from "#shared/config.ts";
import { SERVICE_NAME, SERVICE_VERSION } from "#shared/metadata.ts";

import { pathOf } from "./probes.ts";

const FAILED_STATUS = 400;
const SLOW_MILLIS = 2000;
const ALL_PERCENT = 100;
const PRODUCTION_INFO_PERCENT = 10;

export const readWideEventConfig = Effect.fn("readWideEventConfig")(
  function* wideEventConfig() {
    const environment = yield* NODE_ENV;

    const info =
      environment === "production" ? PRODUCTION_INFO_PERCENT : ALL_PERCENT;

    return {
      env: { environment, service: SERVICE_NAME, version: SERVICE_VERSION },
      sampling: {
        keep: [{ status: FAILED_STATUS }, { duration: SLOW_MILLIS }],
        rates: { info },
      },
    } satisfies LoggerConfig;
  }
);

const enrichers = [createUserAgentEnricher(), createRequestSizeEnricher()];

const enrich = (context: EnrichContext) => {
  for (const enricher of enrichers) {
    enricher(context);
  }
};

export const makeWideEvents = (isSilentPath: (path: string) => boolean) => {
  const wideEvent = evlog({ enrich });

  return HttpRouter.middleware(
    (httpEffect) =>
      Effect.flatMap(HttpServerRequest.HttpServerRequest, (request) =>
        isSilentPath(pathOf(request.url)) ? httpEffect : wideEvent(httpEffect)
      ),
    { global: true }
  );
};

export const wideEventLogger = (
  output: Pick<LoggerConfig, "drain" | "silent">
) =>
  Layer.unwrap(
    Effect.map(readWideEventConfig(), (config) =>
      initLoggerLayer({ ...config, ...output })
    )
  );
