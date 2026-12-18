import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  checkManualSkills,
  isManualSkill,
  withManualFrontmatter,
  withManualPolicy,
} from "./manual-skills-core.ts";

const skillFile = (...frontmatter: string[]) =>
  ["---", ...frontmatter, "---", "", "# Title", "", "---", ""].join("\n");

const AUTOMATIC = skillFile(
  "name: k6-perf-test-website",
  "description: Test a website."
);

const MANUAL = skillFile(
  "name: k6-perf-test-website",
  "description: Test a website.",
  "disable-model-invocation: true"
);

const MANUAL_POLICY = "policy:\n  allow_implicit_invocation: false\n";

describe(isManualSkill, () => {
  it.each([
    ["k6-docs", "grafana/skills", true],
    ["k6-test-maintenance", "grafana/skills", true],
    ["k6", "grafana/skills", false],
    ["hono", "honojs/skills", false],
    ["javascript-testing-expert", "dubzzz/fast-check", true],
    ["tdd", "mattpocock/skills", false],
  ])("should decide for %s from %s: %s", (name, source, expected) => {
    expect(isManualSkill(name, source)).toBe(expected);
  });
});

describe(withManualFrontmatter, () => {
  it("should add the field at the end of the frontmatter only", () => {
    expect(withManualFrontmatter(AUTOMATIC, "k6-perf-test-website")).toBe(
      MANUAL
    );
  });

  it("should replace a field that keeps the skill automatic", () => {
    const content = skillFile(
      "name: k6-perf-test-website",
      "disable-model-invocation: false",
      "license: MIT"
    );

    expect(withManualFrontmatter(content, "k6-perf-test-website")).toBe(
      skillFile(
        "name: k6-perf-test-website",
        "disable-model-invocation: true",
        "license: MIT"
      )
    );
  });

  it("should name the file that has no frontmatter", () => {
    expect(() =>
      withManualFrontmatter("# Title\n", "k6-perf-test-website")
    ).toThrow(
      ".agents/skills/k6-perf-test-website/SKILL.md has no frontmatter"
    );
  });

  it("should always give the same file when it runs again", () => {
    fc.assert(
      fc.property(fc.lorem({ mode: "sentences" }), (description) => {
        const once = withManualFrontmatter(
          skillFile("name: x", "description: >-", `  ${description}`),
          "x"
        );

        expect(withManualFrontmatter(once, "x")).toBe(once);
      })
    );
  });
});

describe(withManualPolicy, () => {
  it("should make a policy when the skill has no Codex file", () => {
    expect(withManualPolicy("")).toBe(MANUAL_POLICY);
  });

  it("should keep the interface of the skill", () => {
    const content = 'interface:\n  display_name: "k6 Docs"';

    expect(withManualPolicy(content)).toBe(`${content}\n${MANUAL_POLICY}`);
  });

  it("should replace a policy that allows implicit invocation", () => {
    const content = "policy:\n  allow_implicit_invocation: true\n";

    expect(withManualPolicy(content)).toBe(MANUAL_POLICY);
  });

  it("should add the field to a policy that does not have it", () => {
    const content = "policy:\n  products: [codex]\n";

    expect(withManualPolicy(content)).toBe(
      "policy:\n  allow_implicit_invocation: false\n  products: [codex]\n"
    );
  });

  it.each(["", "interface:\n  a: 1", MANUAL_POLICY])(
    "should give the same file when it runs again on %j",
    (content) => {
      const once = withManualPolicy(content);

      expect(withManualPolicy(once)).toBe(once);
    }
  );
});

describe(checkManualSkills, () => {
  it("should accept a Manual Skill with both fields and an automatic Router Skill", () => {
    const problems = checkManualSkills([
      {
        name: "k6-perf-test-website",
        source: "grafana/skills",
        skill: MANUAL,
        codex: MANUAL_POLICY,
      },
      {
        name: "k6",
        source: "grafana/skills",
        skill: AUTOMATIC,
        codex: "",
      },
    ]);

    expect(problems).toStrictEqual([]);
  });

  it("should report a Manual Skill that Claude or Codex can start", () => {
    const problems = checkManualSkills([
      {
        name: "k6-perf-test-website",
        source: "grafana/skills",
        skill: AUTOMATIC,
        codex: MANUAL_POLICY,
      },
      { name: "k6-docs", source: "grafana/skills", skill: MANUAL, codex: "" },
    ]);

    expect(problems).toStrictEqual([
      ".agents/skills/k6-perf-test-website/SKILL.md is a Manual Skill but an agent can start it: run `bun run skills:manual`",
      ".agents/skills/k6-docs/agents/openai.yaml is a Manual Skill but an agent can start it: run `bun run skills:manual`",
    ]);
  });

  it("should report a Router Skill that no agent can start", () => {
    const problems = checkManualSkills([
      {
        name: "k6",
        source: "grafana/skills",
        skill: MANUAL,
        codex: "",
      },
    ]);

    expect(problems).toStrictEqual([
      ".agents/skills/k6 is a Router Skill, so it must stay automatic: remove `disable-model-invocation` and `allow_implicit_invocation: false`",
    ]);
  });
});
