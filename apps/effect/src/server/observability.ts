import { Effect, Layer, Redacted } from "effect";
import { Otlp } from "effect/observability";

import {
  OTEL_EXPORTER_OTLP_ENDPOINT,
  OTEL_EXPORTER_OTLP_HEADERS,
  readAll,
} from "#shared/config.ts";
import { SERVICE_NAME, SERVICE_VERSION } from "#shared/metadata.ts";
import { toHeaderRecord } from "#shared/otlp-headers.ts";

export const observability = Layer.unwrap(
  Effect.gen(function* telemetry() {
    const { endpoint, headers } = yield* readAll({
      endpoint: OTEL_EXPORTER_OTLP_ENDPOINT,
      headers: OTEL_EXPORTER_OTLP_HEADERS,
    });

    return Otlp.layer({
      baseUrl: endpoint.toString(),
      headers: toHeaderRecord(Redacted.value(headers)),
      resource: {
        serviceName: SERVICE_NAME,
        serviceVersion: SERVICE_VERSION,
      },
    });
  })
);
