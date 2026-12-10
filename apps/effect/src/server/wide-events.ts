import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerRequest } from "effect/http";
import type { EnrichContext, LoggerConfig } from "evlog";
import { evlog, initLoggerLayer } from "evlog/effect";
import {
  createRequestSizeEnricher,
  createUserAgentEnricher,
} from "evlog/enrichers";

import { WIDE_EVENT_INFO_SAMPLE_RATE } from "#shared/config.ts";
import { SERVICE_NAME, SERVICE_VERSION } from "#shared/metadata.ts";

import { pathOf } from "./probes.ts";

const FAILED_STATUS = 400;
const SLOW_MILLIS = 2000;

export const readWideEventConfig = Effect.fn("readWideEventConfig")(
  function* wideEventConfig() {
    const info = yield* WIDE_EVENT_INFO_SAMPLE_RATE;

    return {
      env: { service: SERVICE_NAME, version: SERVICE_VERSION },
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
