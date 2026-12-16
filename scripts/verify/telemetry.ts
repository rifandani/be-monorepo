import { Result, Schema } from "effect";

export interface TelemetryExport {
  readonly path: string;
  readonly contentType: string;
  readonly body: Buffer;
}

export const MAPLE_LOCAL = "http://127.0.0.1:4318";

const MAPLE_URLS: ReadonlyMap<string, string> = new Map([
  ["/v1/logs", `${MAPLE_LOCAL}/v1/logs`],
  ["/v1/metrics", `${MAPLE_LOCAL}/v1/metrics`],
  ["/v1/traces", `${MAPLE_LOCAL}/v1/traces`],
]);

export const mapleUrlOf = (path: string): string | undefined =>
  MAPLE_URLS.get(path);

const decodeLogs = Schema.decodeUnknownResult(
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

type DecodedLogs = Result.Result.Success<ReturnType<typeof decodeLogs>>;

const wideEventsOf = ({
  resourceLogs,
}: DecodedLogs): readonly Schema.JsonObject[] =>
  resourceLogs.flatMap(({ scopeLogs }) =>
    scopeLogs.flatMap(({ logRecords }) =>
      logRecords.map((record) => record.body.stringValue)
    )
  );

interface WideEvents {
  readonly events: readonly Schema.JsonObject[];
  readonly failures: readonly string[];
}

export const readWideEvents = (
  exports: readonly TelemetryExport[]
): WideEvents => {
  const decoded = exports.flatMap(({ body, contentType, path }) =>
    path === "/v1/logs" && contentType.startsWith("application/json")
      ? [decodeLogs(body.toString("utf-8"))]
      : []
  );

  return {
    events: decoded.flatMap((result) =>
      Result.isSuccess(result) ? wideEventsOf(result.success) : []
    ),
    failures: decoded.flatMap((result) =>
      Result.isFailure(result) ? [String(result.failure)] : []
    ),
  };
};

export const hasSpan = (
  exports: readonly TelemetryExport[],
  traceId: string
): boolean =>
  exports.some(
    ({ body, path }) =>
      path === "/v1/traces" && body.includes(Buffer.from(traceId, "hex"))
  );
