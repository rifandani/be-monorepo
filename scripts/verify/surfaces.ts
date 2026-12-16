import type { Schema } from "effect";

export interface VerifyCase {
  readonly request: {
    readonly method: "GET";
    readonly path: `/${string}`;
    readonly headers?: Readonly<Record<string, string>>;
  };
  readonly expected: {
    readonly status: number;
    readonly body?: Schema.Json;
    readonly wideEvents: number;
    readonly hasSpan: boolean;
  };
}

export interface Surface {
  readonly name: string;
  readonly cases: readonly VerifyCase[];
}

const HEALTHY = { checks: [], status: "ok" };

export const PROBES_SURFACE: Surface = {
  name: "probes",
  cases: [
    {
      request: { method: "GET", path: "/health/startup" },
      expected: { status: 200, body: HEALTHY, wideEvents: 0, hasSpan: false },
    },
    {
      request: { method: "GET", path: "/health/live" },
      expected: { status: 200, body: HEALTHY, wideEvents: 0, hasSpan: false },
    },
    {
      request: { method: "GET", path: "/health/ready" },
      expected: { status: 200, body: HEALTHY, wideEvents: 0, hasSpan: true },
    },
    {
      request: { method: "GET", path: "/health/not-a-probe" },
      expected: { status: 404, wideEvents: 1, hasSpan: true },
    },
  ],
};
