import { describe, expect, it } from "vitest";

import { hasSpan, readWideEvents } from "./telemetry.ts";
import type { TelemetryExport } from "./telemetry.ts";

const TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736";

const wideEvent = {
  level: "info",
  method: "GET",
  path: "/health/nope",
  status: 404,
  traceId: TRACE_ID,
};

const OTHER_TRACE_ID = "0af7651916cd43dd8448eb211c80319c";

const logsBody = (...bodies: readonly string[]) =>
  JSON.stringify({
    resourceLogs: [
      {
        resource: { attributes: [] },
        scopeLogs: [
          {
            logRecords: bodies.map((stringValue) => ({
              body: { stringValue },
              severityText: "INFO",
            })),
          },
        ],
      },
    ],
  });

const jsonLogs = (...bodies: readonly string[]): TelemetryExport => ({
  body: Buffer.from(logsBody(...bodies)),
  contentType: "application/json",
  path: "/v1/logs",
});

const protobuf = (path: string): TelemetryExport => ({
  body: Buffer.concat([
    Buffer.from([10, 16]),
    Buffer.from(TRACE_ID, "hex"),
    Buffer.from([18, 8]),
  ]),
  contentType: "application/x-protobuf",
  path,
});

describe(readWideEvents, () => {
  it("should read each Wide Event of each JSON log export", () => {
    const exports = [
      jsonLogs(JSON.stringify(wideEvent), JSON.stringify(wideEvent)),
      jsonLogs(JSON.stringify(wideEvent)),
    ];

    const events = readWideEvents(exports);

    expect(events).toStrictEqual([wideEvent, wideEvent, wideEvent]);
  });

  it("should skip traces and the protobuf logs, which are not Wide Events", () => {
    const exports = [protobuf("/v1/traces"), protobuf("/v1/logs")];

    expect(readWideEvents(exports)).toStrictEqual([]);
  });

  it("should refuse an export that it cannot read, so that a lost Wide Event is not silence", () => {
    const exports = [jsonLogs("t is reachable at http://localhost")];

    expect(() => readWideEvents(exports)).toThrow(/resourceLogs/u);
  });
});

describe(hasSpan, () => {
  it("should find the trace ID that a trace export has as bytes", () => {
    const exports = [protobuf("/v1/traces")];

    expect(hasSpan(exports, TRACE_ID)).toBeTruthy();
    expect(hasSpan(exports, OTHER_TRACE_ID)).toBeFalsy();
  });

  it("should not take a log with the trace ID for a span", () => {
    expect(hasSpan([protobuf("/v1/logs")], TRACE_ID)).toBeFalsy();
  });
});
