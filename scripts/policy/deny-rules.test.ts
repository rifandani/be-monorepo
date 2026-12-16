import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const ROOT = new URL("../../", import.meta.url);

const REAL_SECRET_FILES = [
  { file: ".env", rule: ".env" },
  { file: ".env.local", rule: ".env.*" },
  { file: ".env.production", rule: ".env.*" },
  { file: "certs/server.key", rule: "**/*.key" },
  { file: "certs/server.pem", rule: "**/*.pem" },
  { file: "secrets/db_password", rule: "**/secrets/*" },
  { file: ".claude/.credentials.json", rule: "**/.credentials*" },
  { file: ".credentials.bak", rule: "**/.credentials*" },
  { file: ".aws/credentials", rule: "**/*credentials" },
  { file: ".git-credentials", rule: "**/*credentials" },
  { file: "credentials.json", rule: "**/*credentials.json" },
  {
    file: "gcloud/application_default_credentials.json",
    rule: "**/*credentials.json",
  },
  { file: "config/credentials.yml", rule: "**/*credentials.yml" },
  { file: "config/credentials.yaml", rule: "**/*credentials.yaml" },
  { file: ".cargo/credentials.toml", rule: "**/*credentials.toml" },
  { file: "downloads/credentials.csv", rule: "**/*credentials.csv" },
] as const;

const settings: {
  readonly permissions: { readonly deny: readonly string[] };
} = JSON.parse(readFileSync(new URL(".claude/settings.json", ROOT), "utf-8"));

const readRules = settings.permissions.deny.flatMap(
  (rule) => /^Read\((?<glob>.+)\)$/u.exec(rule)?.groups?.glob ?? []
);

const gitignorePatternWithoutCase = (rule: string) => {
  const glob = rule
    .replace(/^\*\*\//u, "")
    .replaceAll(/[.+?^${}()|[\]\\]/gu, String.raw`\$&`)
    .replaceAll("*", "[^/]*");

  return new RegExp(`(?:^|/)${glob}(?:/|$)`, "iu");
};

const filesInRealFolders = (folder: string): readonly string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}/${entry.name}`;

    return entry.isDirectory() ? filesInRealFolders(path) : [path];
  });

const libraryFiles = [
  ...new Set(
    filesInRealFolders(fileURLToPath(new URL("node_modules", ROOT))).map(
      (path) => path.replace(/^.*\/node_modules\//u, "")
    )
  ),
];

describe("Claude Code deny rules", () => {
  it("should hide no library file, except types that no file imports", () => {
    const hidden = readRules.flatMap((rule) => {
      const pattern = gitignorePatternWithoutCase(rule);

      return libraryFiles
        .values()
        .filter((file) => pattern.test(file))
        .map((file) => `${rule} hides ${file}`)
        .toArray();
    });

    expect(hidden).toStrictEqual([
      "**/secrets/* hides @types/k6/secrets/index.d.ts",
    ]);
  });

  it("should have an example of a real secret file for each rule", () => {
    const rulesWithExample = new Set<string>(
      REAL_SECRET_FILES.map(({ rule }) => rule)
    );

    expect(new Set(readRules)).toStrictEqual(rulesWithExample);
  });

  it.each(REAL_SECRET_FILES)(
    "should hide $file with the rule $rule",
    ({ file, rule }) => {
      expect(file).toMatch(gitignorePatternWithoutCase(rule));
    }
  );
});
