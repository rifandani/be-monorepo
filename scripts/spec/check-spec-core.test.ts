import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { judgeRun, planChecks, readExpectation } from "./check-spec-core.ts";
import type { SpecCheck } from "./check-spec-core.ts";

const SERVER = "apps/effect/src/server";

const passCheck: SpecCheck = {
  spec: `${SERVER}/CircuitBreaker.tla`,
  config: `${SERVER}/CircuitBreaker.cfg`,
  kind: "pass",
};

const brokenCheck: SpecCheck = {
  spec: `${SERVER}/CircuitBreaker.tla`,
  config: `${SERVER}/CircuitBreaker.racy-admit.broken.cfg`,
  kind: "broken",
};

const everystateResultArb = fc.constantFrom(
  { status: "ok", exitCode: 0 },
  { status: "assume", exitCode: 10 },
  { status: "deadlock", exitCode: 11 },
  { status: "invariant", exitCode: 12 },
  { status: "liveness", exitCode: 13 }
);

const offsetArb = fc.oneof(fc.integer({ min: 1 }), fc.integer({ max: -1 }));

const wrongExitArb = fc
  .tuple(everystateResultArb, offsetArb)
  .map(([{ status, exitCode }, offset]) => ({
    status,
    exitCode: exitCode + offset,
  }));

describe(planChecks, () => {
  it("should check the config of a Design Spec and each of its Broken Configs", () => {
    const files = [
      `${SERVER}/CircuitBreaker.tla`,
      `${SERVER}/CircuitBreaker.cfg`,
      `${SERVER}/CircuitBreaker.racy-admit.broken.cfg`,
      `${SERVER}/breaker.ts`,
    ];

    const plan = planChecks(files);

    expect(plan).toStrictEqual({
      checks: [
        {
          spec: `${SERVER}/CircuitBreaker.tla`,
          config: `${SERVER}/CircuitBreaker.cfg`,
          kind: "pass",
        },
        {
          spec: `${SERVER}/CircuitBreaker.tla`,
          config: `${SERVER}/CircuitBreaker.racy-admit.broken.cfg`,
          kind: "broken",
        },
      ],
      problems: [],
    });
  });

  it("should check a second Design Spec with no change", () => {
    const files = [
      "apps/effect/src/server/Admission.tla",
      "apps/effect/src/server/Admission.cfg",
      `${SERVER}/CircuitBreaker.tla`,
      `${SERVER}/CircuitBreaker.cfg`,
    ];

    const plan = planChecks(files);

    expect(plan.checks.map((check) => check.config)).toStrictEqual([
      "apps/effect/src/server/Admission.cfg",
      `${SERVER}/CircuitBreaker.cfg`,
    ]);
  });

  it("should not take a Broken Config of another Design Spec", () => {
    const files = [
      `${SERVER}/CircuitBreaker.tla`,
      `${SERVER}/CircuitBreaker.cfg`,
      `${SERVER}/CircuitBreakers.racy-admit.broken.cfg`,
      `${SERVER}/other/CircuitBreaker.racy-admit.broken.cfg`,
    ];

    const plan = planChecks(files);

    expect(plan.problems).toStrictEqual([
      `${SERVER}/CircuitBreakers.racy-admit.broken.cfg has no Design Spec ${SERVER}/CircuitBreakers.tla`,
      `${SERVER}/other/CircuitBreaker.racy-admit.broken.cfg has no Design Spec ${SERVER}/other/CircuitBreaker.tla`,
    ]);
  });

  it("should not run the conformance config that the property test reads", () => {
    const files = [
      `${SERVER}/CircuitBreaker.tla`,
      `${SERVER}/CircuitBreaker.cfg`,
      `${SERVER}/CircuitBreaker.conform.cfg`,
    ];

    const plan = planChecks(files);

    expect(plan).toStrictEqual({ checks: [passCheck], problems: [] });
  });

  it("should report a Design Spec that has no config", () => {
    const files = [`${SERVER}/CircuitBreaker.tla`];

    const plan = planChecks(files);

    expect(plan.problems).toStrictEqual([
      `${SERVER}/CircuitBreaker.tla has no config ${SERVER}/CircuitBreaker.cfg`,
    ]);
  });

  it("should skip specs in hidden folders and vendored repositories", () => {
    const files = [
      ".claude/skills/formal-verification/example/Charge.tla",
      "repos/effect/Charge.tla",
      "node_modules/everystate/Charge.tla",
    ];

    const plan = planChecks(files);

    expect(plan).toStrictEqual({ checks: [], problems: [] });
  });
});

describe(readExpectation, () => {
  it("should read the property that a Broken Config must break", () => {
    const config =
      "\\* Broken Config: racy admit.\n\\* expect: AtMostOneProbe\nSPECIFICATION Spec\n";

    const expected = readExpectation(config);

    expect(expected).toBe("AtMostOneProbe");
  });

  it("should give nothing when the config names no property", () => {
    const config = "SPECIFICATION Spec\nINVARIANT TypeOK\n";

    const expected = readExpectation(config);

    expect(expected).toBeUndefined();
  });
});

describe(judgeRun, () => {
  it("should pass a config whose Spec Check finds nothing", () => {
    const run = {
      exitCode: 0,
      stdout: `Model checking completed.\n${JSON.stringify({ status: "ok", distinct: 539, depth: 12 })}\n`,
    };

    const verdict = judgeRun(passCheck, undefined, run);

    expect(verdict).toStrictEqual({
      passed: true,
      summary: `ok    ${SERVER}/CircuitBreaker.cfg: no violation (539 distinct states, depth 12)`,
    });
  });

  it("should pass a Broken Config that breaks its expected invariant", () => {
    const run = {
      exitCode: 12,
      stdout: JSON.stringify({
        status: "invariant",
        name: "AtMostOneProbe",
        distinct: 118,
        depth: 5,
      }),
    };

    const verdict = judgeRun(brokenCheck, "AtMostOneProbe", run);

    expect(verdict).toStrictEqual({
      passed: true,
      summary: `ok    ${SERVER}/CircuitBreaker.racy-admit.broken.cfg: AtMostOneProbe is violated, as expected (118 distinct states, depth 5)`,
    });
  });

  it("should pass a Broken Config that breaks liveness when it expects liveness", () => {
    const run = {
      exitCode: 13,
      stdout: JSON.stringify({ status: "liveness", distinct: 539, depth: 12 }),
    };

    const verdict = judgeRun(brokenCheck, "liveness", run);

    expect(verdict.passed).toBeTruthy();
  });

  it("should fail a Broken Config that passes", () => {
    const run = {
      exitCode: 0,
      stdout: JSON.stringify({ status: "ok", distinct: 539, depth: 12 }),
    };

    const verdict = judgeRun(brokenCheck, "AtMostOneProbe", run);

    expect(verdict).toStrictEqual({
      passed: false,
      summary: `FAIL  ${SERVER}/CircuitBreaker.racy-admit.broken.cfg: expected a violation of AtMostOneProbe, got ok`,
    });
  });

  it("should fail a Broken Config that breaks another property", () => {
    const run = {
      exitCode: 12,
      stdout: JSON.stringify({ status: "invariant", name: "TypeOK" }),
    };

    const verdict = judgeRun(brokenCheck, "AtMostOneProbe", run);

    expect(verdict.summary).toBe(
      `FAIL  ${SERVER}/CircuitBreaker.racy-admit.broken.cfg: expected a violation of AtMostOneProbe, got invariant TypeOK`
    );
  });

  it("should fail a Broken Config that names no property", () => {
    const run = {
      exitCode: 12,
      stdout: JSON.stringify({ status: "invariant", name: "TypeOK" }),
    };

    const verdict = judgeRun(brokenCheck, undefined, run);

    expect(verdict.summary).toBe(
      `FAIL  ${SERVER}/CircuitBreaker.racy-admit.broken.cfg: a Broken Config needs a "\\* expect: <property>" line`
    );
  });

  it("should fail a config whose Spec Check finds a violation", () => {
    const run = {
      exitCode: 12,
      stdout: JSON.stringify({
        status: "invariant",
        name: "AtMostOneProbe",
      }),
    };

    const verdict = judgeRun(passCheck, undefined, run);

    expect(verdict.summary).toBe(
      `FAIL  ${SERVER}/CircuitBreaker.cfg: expected no violation, got invariant AtMostOneProbe`
    );
  });

  it("should fail a run that gives no JSON result", () => {
    const run = {
      exitCode: 150,
      stdout: "Parse error in CircuitBreaker.tla\n",
    };

    const verdict = judgeRun(passCheck, undefined, run);

    expect(verdict.summary).toBe(
      `FAIL  ${SERVER}/CircuitBreaker.cfg: everystate gave no JSON result (exit 150)`
    );
  });

  it("should never pass a run whose exit code does not agree with its status", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(passCheck, brokenCheck),
        wrongExitArb,
        fc.option(fc.string(), { nil: undefined }),
        (check, { status, exitCode }, name) => {
          const run = { exitCode, stdout: JSON.stringify({ status, name }) };

          const verdict = judgeRun(check, name ?? status, run);

          expect(verdict.passed).toBeFalsy();
        }
      )
    );
  });
});
