import { describe, expect, it } from "vitest";

import type { RequestCase, Surface } from "./surfaces.ts";
import { SURFACES } from "./surfaces.ts";
import { isReadOnly, skippedForTarget } from "./target-plan.ts";

const ORIGIN = "https://effect.example";

const caseOf = (
  method: RequestCase["request"]["method"],
  declared?: boolean
): RequestCase => ({
  expected: { hasSpan: true, status: 200, wideEvents: 1 },
  request: { method, path: "/widgets" },
  ...(declared !== undefined && { isReadOnly: declared }),
});

const widgets: Surface = {
  description: "the widgets",
  name: "widgets",
  requests: () => [
    caseOf("GET"),
    { ...caseOf("POST"), name: "create" },
    { ...caseOf("POST", true), name: "search" },
  ],
  routes: ["GET /widgets", "POST /widgets"],
};

const cli: Surface = {
  commands: [{ args: ["health", "ready"], expected: { exitCode: 0 } }],
  description: "the CLI",
  name: "cli",
  routes: [],
};

describe(isReadOnly, () => {
  it.each([
    { expected: true, method: "GET" },
    { expected: true, method: "HEAD" },
    { expected: true, method: "OPTIONS" },
    { expected: false, method: "POST" },
    { expected: false, method: "DELETE" },
  ] as const)("should give $expected for $method", ({ expected, method }) => {
    expect(isReadOnly(caseOf(method))).toBe(expected);
  });

  it("should use what the case states and not its method", () => {
    expect([
      isReadOnly(caseOf("POST", true)),
      isReadOnly(caseOf("GET", false)),
    ]).toStrictEqual([true, false]);
  });
});

describe(skippedForTarget, () => {
  it("should name each check that changes state or needs the process", () => {
    const process = "it needs access to the process";

    expect(skippedForTarget([widgets, cli], ORIGIN)).toStrictEqual([
      {
        name: "widgets: POST /widgets (create)",
        reason: "it is not a read-only request",
      },
      { name: "cli: health ready", reason: process },
      { name: "each request: Wide Events", reason: process },
      { name: "each request: exported span", reason: process },
      { name: "app start", reason: process },
      { name: "Wide Event exports with an error", reason: process },
      { name: "Wide Events of no request", reason: process },
      { name: "app stop", reason: process },
    ]);
  });

  it("should send only read-only requests of the real surfaces", () => {
    const sent = SURFACES.flatMap(({ requests }) => requests?.(ORIGIN) ?? [])
      .filter(isReadOnly)
      .filter(
        ({ request }) => !["GET", "HEAD", "OPTIONS"].includes(request.method)
      )
      .map(
        ({ name, request }) =>
          `${request.method} ${request.path} ${String(name)}`
      );

    expect(sent).toStrictEqual([
      "POST /mcp discover",
      "POST /mcp list",
      "POST /mcp healthStartup",
      "POST /mcp healthLive",
      "POST /mcp healthReady",
      "POST /mcp not the Allowed Origin",
      "POST /mcp body above the limit",
    ]);
  });
});
