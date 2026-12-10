import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  checkMarkdown,
  checkSkillLayout,
  isCheckedDoc,
} from "./check-docs-core.ts";

const existsOnly =
  (...paths: string[]) =>
  (repoPath: string) =>
    paths.includes(repoPath);

const ADR = "docs/adr/0005-property-based-tests.md";

describe(checkMarkdown, () => {
  it("should accept a link to an ADR file with the same number", () => {
    const content = "See [ADR-0005](./adr/0005-property-based-tests.md).";

    const problems = checkMarkdown("docs/testing.md", content, existsOnly(ADR));

    expect(problems).toStrictEqual([]);
  });

  it("should report a link whose target does not exist", () => {
    const content = "See [ADR-0019](./adr/0019-gone.md).";

    const problems = checkMarkdown("docs/testing.md", content, existsOnly(ADR));

    expect(problems.map((problem) => problem.line)).toStrictEqual([1]);
  });

  it("should report a link whose ADR number differs from the target file", () => {
    const content = "See [ADR-0009](./adr/0005-property-based-tests.md).";

    const problems = checkMarkdown("docs/testing.md", content, existsOnly(ADR));

    expect(problems[0]?.message).toContain("ADR-0009");
  });

  it("should report a bare ADR number in prose", () => {
    const content = "Use a Property Test (ADR-0005).";

    const problems = checkMarkdown("docs/testing.md", content, existsOnly(ADR));

    expect(problems[0]?.message).toContain("bare ADR-0005");
  });

  it("should report a bare ADR number in a table cell of an ADR", () => {
    const content = "| An edge value | Property Test | 0005 |";

    const problems = checkMarkdown(
      "docs/adr/0009-resilience-policy.md",
      content,
      existsOnly(ADR)
    );

    expect(problems).toHaveLength(1);
  });

  it("should ignore links and ADR numbers inside code", () => {
    const content = [
      "Write `ADR-0042` and `[x](missing.md)` in code.",
      "```",
      "[y](missing.md) ADR-0042",
      "```",
    ].join("\n");

    const problems = checkMarkdown("AGENTS.md", content, existsOnly());

    expect(problems).toStrictEqual([]);
  });

  it("should never check the target of an external link", () => {
    fc.assert(
      fc.property(fc.webUrl(), (url) => {
        const problems = checkMarkdown(
          "README.md",
          `[site](${url})`,
          existsOnly()
        );

        expect(problems).toStrictEqual([]);
      })
    );
  });

  it("should always report a bare ADR number on the line where it is", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 9999 }), (lineIndex) => {
        const content = `${"\n".repeat(lineIndex)}See ADR-0001.`;

        const problems = checkMarkdown("docs/x.md", content, existsOnly());

        expect(problems.map((problem) => problem.line)).toStrictEqual([
          lineIndex + 1,
        ]);
      })
    );
  });
});

describe(isCheckedDoc, () => {
  it("should check repo docs and skip changelogs, vendored repos and dot folders", () => {
    const files = [
      "docs/adr/0001-unit-tests-are-pure-module-logic-and-api-routes-only.md",
      "apps/effect/CHANGELOG.md",
      "repos/effect/README.md",
      ".agents/skills/gh/SKILL.md",
      "apps/hono/node_modules/x/README.md",
      "apps/effect/src/main.ts",
    ];

    const checked = files.filter(isCheckedDoc);

    expect(checked).toStrictEqual([
      "docs/adr/0001-unit-tests-are-pure-module-logic-and-api-routes-only.md",
    ]);
  });
});

describe(checkSkillLayout, () => {
  const noLinks = new Map<string, string | undefined>();

  it("should accept .claude/skills as one symlink to .agents/skills", () => {
    const layout = {
      agentsSkills: ["gh"],
      lockedSkills: ["gh"],
      claudeSkillsDirLink: "../.agents/skills",
      claudeSkillLinks: noLinks,
    };

    expect(checkSkillLayout(layout)).toStrictEqual([]);
  });

  it("should report a .claude/skills symlink to another folder", () => {
    const layout = {
      agentsSkills: ["gh"],
      lockedSkills: ["gh"],
      claudeSkillsDirLink: "../skills",
      claudeSkillLinks: noLinks,
    };

    expect(checkSkillLayout(layout)).toHaveLength(1);
  });

  it("should accept one relative symlink per skill", () => {
    const layout = {
      agentsSkills: ["gh"],
      lockedSkills: ["gh"],
      claudeSkillsDirLink: undefined,
      claudeSkillLinks: new Map([["gh", "../../.agents/skills/gh"]]),
    };

    expect(checkSkillLayout(layout)).toStrictEqual([]);
  });

  it("should report a copied skill folder in .claude/skills", () => {
    const layout = {
      agentsSkills: ["effect"],
      lockedSkills: ["effect"],
      claudeSkillsDirLink: undefined,
      claudeSkillLinks: new Map([["effect", undefined]]),
    };

    expect(checkSkillLayout(layout)).toHaveLength(1);
  });

  it("should report a locked skill with no source and a link with no source", () => {
    const layout = {
      agentsSkills: [],
      lockedSkills: ["fallow"],
      claudeSkillsDirLink: undefined,
      claudeSkillLinks: new Map([["wt", "../../.agents/skills/wt"]]),
    };

    expect(checkSkillLayout(layout)).toHaveLength(2);
  });
});
