import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { VerifyCase } from "./surfaces.ts";
import { judgeCase, toEvidence, report } from "./verify-core.ts";
import type { Exchange, Run } from "./verify-core.ts";

const liveCase: VerifyCase = {
  expected: {
    body: { checks: [], status: "ok" },
    hasSpan: false,
    status: 200,
    wideEvents: 0,
  },
  request: { method: "GET", path: "/health/live" },
};

const liveExchange: Exchange = {
  hasSpan: false,
  request: { headers: {}, method: "GET", path: "/health/live" },
  response: {
    body: { checks: [], status: "ok" },
    headers: { "content-type": "application/json" },
    status: 200,
  },
  traceId: "4bf92f3577b34da6a3ce929d0e0e4736",
  wideEvents: [],
};

const passedCheck = {
  actual: 200,
  expected: 200,
  name: "GET /health/live: status",
  passed: true,
};

const liveRun: Run = {
  appLog: [],
  checks: [passedCheck],
  commit: { dirty: false, sha: "5c1370caff457cf4b6a5d5ed54403a0f89996850" },
  exchanges: [liveExchange],
  isExportedToMaple: false,
  otherWideEvents: [],
  startedAt: "2026-12-16T07:00:00.000Z",
  surface: "probes",
};

const failuresOf = (exchange: Exchange) =>
  judgeCase(liveCase, exchange).filter((check) => !check.passed);

describe(judgeCase, () => {
  it("should pass a Probe that answers and stays silent", () => {
    const checks = judgeCase(liveCase, liveExchange);

    expect(checks.map(({ name, passed }) => ({ name, passed }))).toStrictEqual([
      { name: "GET /health/live: status", passed: true },
      { name: "GET /health/live: body", passed: true },
      { name: "GET /health/live: Wide Events", passed: true },
      { name: "GET /health/live: exported span", passed: true },
    ]);
  });

  it("should name the expected and the actual status and body", () => {
    const failures = failuresOf({
      ...liveExchange,
      response: { body: "down", headers: {}, status: 503 },
    });

    expect(failures).toStrictEqual([
      {
        actual: 503,
        expected: 200,
        name: "GET /health/live: status",
        passed: false,
      },
      {
        actual: "down",
        expected: { checks: [], status: "ok" },
        name: "GET /health/live: body",
        passed: false,
      },
    ]);
  });

  it("should fail a Probe that makes a Wide Event or a span", () => {
    const failures = failuresOf({
      ...liveExchange,
      hasSpan: true,
      wideEvents: [{ path: "/health/live" }],
    });

    expect(failures).toStrictEqual([
      {
        actual: 1,
        expected: 0,
        name: "GET /health/live: Wide Events",
        passed: false,
      },
      {
        actual: true,
        expected: false,
        name: "GET /health/live: exported span",
        passed: false,
      },
    ]);
  });

  it("should not compare a body that the case does not state", () => {
    const { body: _body, ...expected } = liveCase.expected;

    const checks = judgeCase({ ...liveCase, expected }, liveExchange);

    expect(checks.map((check) => check.name)).not.toContain(
      "GET /health/live: body"
    );
  });

  it("should fail a request that got no response", () => {
    const { response: _response, ...unanswered } = liveExchange;

    expect(failuresOf(unanswered)).toStrictEqual([
      {
        actual: "no response",
        expected: 200,
        name: "GET /health/live: status",
        passed: false,
      },
      {
        actual: "no response",
        expected: { checks: [], status: "ok" },
        name: "GET /health/live: body",
        passed: false,
      },
    ]);
  });
});

describe(toEvidence, () => {
  it("should keep the run and give its result", () => {
    expect(toEvidence(liveRun)).toStrictEqual({ ...liveRun, result: "pass" });
  });

  it("should fail when one check fails", () => {
    const run = {
      ...liveRun,
      checks: [passedCheck, { ...passedCheck, actual: 503, passed: false }],
    };

    expect(toEvidence(run).result).toBe("fail");
  });

  it("should fail a run that has no checks", () => {
    expect(toEvidence({ ...liveRun, checks: [] }).result).toBe("fail");
  });

  it("should not contain the value of a secret header, also where the app repeats it", () => {
    const bearer = "ey-request-bearer-value";
    const session = "s3ss10n-value";
    const issued = "new-session-value";

    const evidence = toEvidence({
      ...liveRun,
      appLog: [`request with ${bearer}`],
      checks: [{ ...passedCheck, actual: `got ${issued}`, passed: false }],
      exchanges: [
        {
          ...liveExchange,
          request: {
            headers: {
              Authorization: `Bearer ${bearer}`,
              cookie: `language=id; session=${session}`,
            },
            method: "GET",
            path: "/health/live",
          },
          response: {
            body: { echo: [`your cookie is ${session}`] },
            headers: {
              "set-cookie": `session=${issued}; Path=/; HttpOnly`,
              vary: "Origin",
            },
            status: 200,
          },
          wideEvents: [{ headers: { "x-api-key": "short" }, note: bearer }],
        },
      ],
    });

    expect(evidence.exchanges).toStrictEqual([
      {
        ...liveExchange,
        request: {
          headers: { Authorization: "[redacted]", cookie: "[redacted]" },
          method: "GET",
          path: "/health/live",
        },
        response: {
          body: { echo: ["your cookie is [redacted]"] },
          headers: { "set-cookie": "[redacted]", vary: "Origin" },
          status: 200,
        },
        wideEvents: [
          { headers: { "x-api-key": "[redacted]" }, note: "[redacted]" },
        ],
      },
    ]);
    expect(evidence.appLog).toStrictEqual(["request with [redacted]"]);
    expect(evidence.checks[0]?.actual).toBe("got [redacted]");
  });

  it("should keep a CORS header, which has no secret value", () => {
    const headers = { "access-control-allow-credentials": "true" };

    const evidence = toEvidence({
      ...liveRun,
      exchanges: [
        { ...liveExchange, response: { body: "", headers, status: 200 } },
      ],
    });

    expect(evidence.exchanges[0]?.response?.headers).toStrictEqual(headers);
  });

  it("should never contain a secret header value", () => {
    const secretHeader = fc.constantFrom(
      "authorization",
      "Cookie",
      "set-cookie",
      "proxy-authorization",
      "x-api-key",
      "x-auth-token"
    );

    const secretValue = fc
      .array(fc.constantFrom("Q", "Z", "7", "_", "=", "/", "+"), {
        minLength: 12,
      })
      .map((characters) => `QZ${characters.join("")}`);

    fc.assert(
      fc.property(secretHeader, secretValue, (name, value) => {
        const evidence = toEvidence({
          ...liveRun,
          appLog: [`log ${value}`],
          exchanges: [
            {
              ...liveExchange,
              request: {
                headers: { [name]: value },
                method: "GET",
                path: `/health/live?echo=${value}`,
              },
              wideEvents: [{ nested: { text: `event ${value}` } }],
            },
          ],
        });

        expect(JSON.stringify(evidence)).not.toContain(value);
      })
    );
  });
});

describe(report, () => {
  it("should name the expected and the actual result of a failure", () => {
    const evidence = toEvidence({
      ...liveRun,
      appLog: ["Listening on http://[::]:50123"],
      checks: [passedCheck, { ...passedCheck, actual: 503, passed: false }],
    });

    expect(report(evidence)).toStrictEqual([
      "ok    GET /health/live: status",
      "FAIL  GET /health/live: status: expected 200, got 503",
      "app log:",
      "  Listening on http://[::]:50123",
      "probes: fail, 2 checks, 1 failed",
    ]);
  });

  it("should give only the end of a long app log", () => {
    const appLog = Array.from({ length: 500 }, (_, index) => `line ${index}`);

    const lines = report(toEvidence({ ...liveRun, appLog, checks: [] }));

    expect(lines.slice(0, 2)).toStrictEqual(["app log:", "  line 460"]);
    expect(lines.slice(-2)).toStrictEqual([
      "  line 499",
      "probes: fail, 0 checks, 0 failed",
    ]);
  });

  it("should give no app log when all checks pass", () => {
    const evidence = toEvidence({ ...liveRun, appLog: ["Listening"] });

    expect(report(evidence)).toStrictEqual([
      "ok    GET /health/live: status",
      "probes: pass, 1 checks, 0 failed",
    ]);
  });
});
