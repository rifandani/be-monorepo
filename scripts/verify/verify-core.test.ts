import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { CommandCase, RequestCase } from "./surfaces.ts";
import { judgeCase, judgeCommand, report, toEvidence } from "./verify-core.ts";
import type { CommandRun, Exchange, Run } from "./verify-core.ts";

const liveCase: RequestCase = {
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
  surface: "probes",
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
  commands: [],
  commit: { dirty: false, sha: "5c1370caff457cf4b6a5d5ed54403a0f89996850" },
  exchanges: [liveExchange],
  hasWideEvents: true,
  isExportedToMaple: false,
  otherWideEvents: [],
  skipped: [],
  startedAt: "2026-12-16T07:00:00.000Z",
  surface: "probes",
  target: null,
};

const targetRun: Run = {
  ...liveRun,
  exchanges: [{ ...liveExchange, hasSpan: null, wideEvents: null }],
  hasWideEvents: false,
  skipped: [{ name: "cli: health ready", reason: "it needs the process" }],
  target: "https://effect.example",
};

const readyCommand: CommandCase = {
  args: ["health", "ready"],
  expected: { exitCode: 0, stdout: '{"status":"ok","checks":[]}\n' },
};

const readyRun: CommandRun = {
  args: ["health", "ready"],
  exitCode: 0,
  stderr: "",
  stdout: '{"status":"ok","checks":[]}\n',
  surface: "cli",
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

  it("should not judge the telemetry that a target does not give", () => {
    const checks = judgeCase(liveCase, {
      ...liveExchange,
      hasSpan: null,
      wideEvents: null,
    });

    expect(checks.map(({ name, passed }) => ({ name, passed }))).toStrictEqual([
      { name: "GET /health/live: status", passed: true },
      { name: "GET /health/live: body", passed: true },
    ]);
  });

  it("should not compare a body that the case does not state", () => {
    const { body: _body, ...expected } = liveCase.expected;

    const checks = judgeCase({ ...liveCase, expected }, liveExchange);

    expect(checks.map((check) => check.name)).not.toContain(
      "GET /health/live: body"
    );
  });

  it("should name the case, so that two cases of one path are different", () => {
    const checks = judgeCase({ ...liveCase, name: "silence" }, liveExchange);

    expect(checks[0]?.name).toBe("GET /health/live (silence): status");
  });

  it("should compare a header with a text, with a pattern and with its absence", () => {
    const expected = {
      ...liveCase.expected,
      headers: {
        allow: "POST",
        "server-timing": /^total;dur=/u,
        "set-cookie": null,
        vary: "Origin",
      },
    };

    const headers = {
      "server-timing": "cpu;dur=1",
      "set-cookie": "language=id",
      vary: "Origin",
    };

    const failures = judgeCase(
      { ...liveCase, expected },
      { ...liveExchange, response: { body: "", headers, status: 200 } }
    ).filter((check) => check.name.includes("header") && !check.passed);

    expect(failures).toStrictEqual([
      {
        actual: null,
        expected: "POST",
        name: "GET /health/live: header allow",
        passed: false,
      },
      {
        actual: "cpu;dur=1",
        expected: "/^total;dur=/u",
        name: "GET /health/live: header server-timing",
        passed: false,
      },
      {
        actual: "language=id",
        expected: null,
        name: "GET /health/live: header set-cookie",
        passed: false,
      },
    ]);
  });

  it("should pass a header that agrees with its pattern", () => {
    const expected = {
      ...liveCase.expected,
      headers: { "content-type": /^application\/json/u },
    };

    const checks = judgeCase({ ...liveCase, expected }, liveExchange);

    expect(checks).toContainEqual({
      actual: "application/json",
      expected: "application/json",
      name: "GET /health/live: header content-type",
      passed: true,
    });
  });

  it("should give the parts of a body that it found", () => {
    const { body: _body, ...rest } = liveCase.expected;

    const verifyCase = {
      ...liveCase,
      expected: { ...rest, bodyIncludes: ['"status":"ok"', '"checks":[1]'] },
    };

    const checks = judgeCase(verifyCase, liveExchange);

    expect(checks).toContainEqual({
      actual: ['"status":"ok"'],
      expected: ['"status":"ok"', '"checks":[1]'],
      name: "GET /health/live: body includes",
      passed: false,
    });
  });

  it("should fail a header and a body part when there is no response", () => {
    const { response: _response, ...unanswered } = liveExchange;

    const verifyCase = {
      ...liveCase,
      expected: {
        ...liveCase.expected,
        bodyIncludes: ["ok"],
        headers: { "set-cookie": null },
      },
    };

    const checks = judgeCase(verifyCase, unanswered);

    expect(
      checks.filter(({ passed }) => !passed).map(({ actual }) => actual)
    ).toStrictEqual([
      "no response",
      "no response",
      "no response",
      "no response",
    ]);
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

describe(judgeCommand, () => {
  it("should pass a command with the correct exit code and stdout", () => {
    expect(
      judgeCommand(readyCommand, readyRun).map(({ name, passed }) => ({
        name,
        passed,
      }))
    ).toStrictEqual([
      { name: "health ready: exit code", passed: true },
      { name: "health ready: stdout", passed: true },
    ]);
  });

  it("should name the expected and the actual exit code and stdout", () => {
    const checks = judgeCommand(readyCommand, {
      ...readyRun,
      exitCode: 1,
      stdout: "",
    });

    expect(checks).toStrictEqual([
      {
        actual: 1,
        expected: 0,
        name: "health ready: exit code",
        passed: false,
      },
      {
        actual: "",
        expected: '{"status":"ok","checks":[]}\n',
        name: "health ready: stdout",
        passed: false,
      },
    ]);
  });

  it("should not compare a stdout that the case does not state", () => {
    const checks = judgeCommand(
      { args: ["health", "live"], expected: { exitCode: 1 } },
      { ...readyRun, args: ["health", "live"], exitCode: 1 }
    );

    expect(checks.map((check) => check.name)).toStrictEqual([
      "health live: exit code",
    ]);
  });
});

describe(toEvidence, () => {
  it("should keep the run and give its result", () => {
    expect(toEvidence(liveRun)).toStrictEqual({ ...liveRun, result: "pass" });
  });

  it("should name the target, the skipped checks and the absence of Wide Events", () => {
    expect(toEvidence(targetRun)).toStrictEqual({
      ...targetRun,
      result: "pass",
    });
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

  it("should keep only the start of a long text, after it removes the secrets", () => {
    const secret = "s3ss10n-value";
    const long = `${"x".repeat(3995)}${secret}${"y".repeat(5000)}`;

    const evidence = toEvidence({
      ...liveRun,
      commands: [{ ...readyRun, stdout: long }],
      exchanges: [
        {
          ...liveExchange,
          request: {
            body: long,
            headers: { cookie: secret },
            method: "POST",
            path: "/mcp",
          },
          response: { body: long, headers: {}, status: 200 },
        },
      ],
    });

    const [exchange] = evidence.exchanges;
    const kept = `${"x".repeat(3995)}[reda... (9005 characters)`;

    expect([
      exchange?.request.body,
      exchange?.response?.body,
      evidence.commands[0]?.stdout,
    ]).toStrictEqual([kept, kept, kept]);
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

  it("should give the target, the skipped checks and the absence of Wide Events", () => {
    expect(report(toEvidence(targetRun))).toStrictEqual([
      "ok    GET /health/live: status",
      "skip  cli: health ready: it needs the process",
      "target: https://effect.example, no Wide Events",
      "probes: pass, 1 checks, 0 failed",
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
