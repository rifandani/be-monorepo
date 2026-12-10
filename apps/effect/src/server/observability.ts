import { Effect, Layer, Redacted } from "effect";
import { Otlp } from "effect/observability";
import type { DrainContext } from "evlog";
import { createOTLPDrain } from "evlog/otlp";
import { createDrainPipeline } from "evlog/pipeline";

import {
  OTEL_EXPORTER_OTLP_ENDPOINT,
  OTEL_EXPORTER_OTLP_HEADERS,
  readAll,
} from "#shared/config.ts";
import { SERVICE_NAME, SERVICE_VERSION } from "#shared/metadata.ts";
import { toHeaderRecord } from "#shared/otlp-headers.ts";

import { wideEventLogger } from "./wide-events.ts";

const BATCH_INTERVAL_MILLIS = 5000;
const BATCH_SIZE = 50;
const DRAIN_ATTEMPTS = 3;

const drainPipeline = createDrainPipeline<DrainContext>({
  batch: { intervalMs: BATCH_INTERVAL_MILLIS, size: BATCH_SIZE },
  retry: { maxAttempts: DRAIN_ATTEMPTS },
});

const readOtlpTarget = Effect.gen(function* otlpTarget() {
  const { endpoint, headers } = yield* readAll({
    endpoint: OTEL_EXPORTER_OTLP_ENDPOINT,
    headers: OTEL_EXPORTER_OTLP_HEADERS,
  });

  return {
    baseUrl: endpoint.toString(),
    headers: toHeaderRecord(Redacted.value(headers)),
  };
});

export const observability = Layer.unwrap(
  Effect.map(readOtlpTarget, ({ baseUrl, headers }) =>
    Otlp.layer({
      baseUrl,
      headers,
      resource: {
        serviceName: SERVICE_NAME,
        serviceVersion: SERVICE_VERSION,
      },
    })
  )
);

export const wideEventExport = Layer.unwrap(
  Effect.map(readOtlpTarget, ({ baseUrl, headers }) =>
    wideEventLogger({
      drain: drainPipeline(
        createOTLPDrain({
          endpoint: baseUrl,
          headers,
          resourceAttributes: { "service.version": SERVICE_VERSION },
          serviceName: SERVICE_NAME,
        })
      ),
    })
  )
);
