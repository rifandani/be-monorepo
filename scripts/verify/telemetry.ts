import { Schema } from "effect";

export interface TelemetryExport {
  readonly path: string;
  readonly contentType: string;
  readonly body: Buffer;
}

const decodeLogs = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      resourceLogs: Schema.Array(
        Schema.Struct({
          scopeLogs: Schema.Array(
            Schema.Struct({
              logRecords: Schema.Array(
                Schema.Struct({
                  body: Schema.Struct({
                    stringValue: Schema.fromJsonString(Schema.JsonObject),
                  }),
                })
              ),
            })
          ),
        })
      ),
    })
  ),
  { errors: "all" }
);

const wideEventsOf = (otlpLogs: string): readonly Schema.JsonObject[] =>
  decodeLogs(otlpLogs).resourceLogs.flatMap(({ scopeLogs }) =>
    scopeLogs.flatMap(({ logRecords }) =>
      logRecords.map((record) => record.body.stringValue)
    )
  );

export const readWideEvents = (
  exports: readonly TelemetryExport[]
): readonly Schema.JsonObject[] =>
  exports
    .filter(
      ({ contentType, path }) =>
        path === "/v1/logs" && contentType.startsWith("application/json")
    )
    .flatMap(({ body }) => wideEventsOf(body.toString("utf-8")));

export const hasSpan = (
  exports: readonly TelemetryExport[],
  traceId: string
): boolean =>
  exports.some(
    ({ body, path }) =>
      path === "/v1/traces" && body.includes(Buffer.from(traceId, "hex"))
  );
