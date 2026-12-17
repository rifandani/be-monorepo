import { describe, expect, it } from "vitest";

import { hasSpan, mapleUrlOf, readWideEvents } from "./telemetry.ts";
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

    const read = readWideEvents(exports);

    expect(read).toStrictEqual({
      events: [wideEvent, wideEvent, wideEvent],
      failures: [],
    });
  });

  it("should skip traces and the protobuf logs, which are not Wide Events", () => {
    const exports = [protobuf("/v1/traces"), protobuf("/v1/logs")];

    expect(readWideEvents(exports)).toStrictEqual({ events: [], failures: [] });
  });

  it("should keep the other Wide Events and give the cause when it cannot read an export", () => {
    const exports = [
      jsonLogs("t is reachable at http://localhost"),
      jsonLogs(JSON.stringify(wideEvent)),
      { ...jsonLogs(), body: Buffer.from("<html>") },
    ];

    const { events, failures } = readWideEvents(exports);

    expect(events).toStrictEqual([wideEvent]);
    expect(failures).toStrictEqual([
      expect.stringContaining("resourceLogs"),
      expect.stringContaining("JSON"),
    ]);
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

describe(mapleUrlOf, () => {
  it.each(["/v1/logs", "/v1/metrics", "/v1/traces"])(
    "should send an export to %s on to the same path of Maple",
    (path) => {
      expect(mapleUrlOf(path)).toBe(`http://127.0.0.1:4318${path}`);
    }
  );

  it.each([
    "/",
    "/v1/logs/../../admin",
    "/v1/logs?x=1",
    "@other.example/v1/logs",
  ])("should not send %s on", (path) => {
    expect(mapleUrlOf(path)).toBeUndefined();
  });
});
