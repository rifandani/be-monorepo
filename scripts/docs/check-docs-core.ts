import path from "node:path";

export interface DocProblem {
  readonly file: string;
  readonly line: number;
  readonly message: string;
}

const linkPattern = /\[(?<text>[^\]]*)\]\((?<target>[^)\s]+)\)/gu;
const adrNumberPattern = /\bADR-(?<number>\d{4})\b/gu;
const bareTableAdrPattern = /\|\s*\d{4}(?:,\s*\d{4})*\s*\|/u;
const adrFilePattern = /(?:^|\/)(?<number>\d{4})-[^/]+\.md$/u;

const isExternal = (target: string) =>
  /^[a-z][a-z0-9+.-]*:/iu.test(target) || target.startsWith("#");

const stripCode = (line: string) => line.replaceAll(/`[^`]*`/gu, "``");

const resolveTarget = (file: string, target: string) => {
  const [withoutAnchor = ""] = target.split("#");
  const decoded = decodeURIComponent(withoutAnchor);

  return path.posix.normalize(
    path.posix.join(path.posix.dirname(file), decoded)
  );
};

type Exists = (repoPath: string) => boolean;

interface LineContext {
  readonly file: string;
  readonly line: number;
  readonly text: string;
}

const problemAt = (context: LineContext, message: string): DocProblem => ({
  file: context.file,
  line: context.line,
  message,
});

const checkLink = (
  context: LineContext,
  linkText: string,
  target: string,
  exists: Exists
): DocProblem[] => {
  if (isExternal(target)) {
    return [];
  }

  const resolved = resolveTarget(context.file, target);

  if (!exists(resolved)) {
    return [
      problemAt(
        context,
        `link target "${target}" does not exist (resolved to ${resolved})`
      ),
    ];
  }

  const textNumber = /ADR-(?<n>\d{4})/u.exec(linkText)?.groups?.n;
  const fileNumber = adrFilePattern.exec(resolved)?.groups?.number;

  return textNumber !== undefined && textNumber !== fileNumber
    ? [
        problemAt(
          context,
          `link text says ADR-${textNumber} but points to ${resolved}`
        ),
      ]
    : [];
};

const checkBareAdrs = (
  context: LineContext,
  linkedSpans: readonly (readonly [number, number])[]
): DocProblem[] =>
  [...context.text.matchAll(adrNumberPattern)].flatMap((match) =>
    linkedSpans.some(([start, end]) => match.index >= start && match.index < end)
      ? []
      : [
          problemAt(
            context,
            `bare ADR-${match.groups?.number ?? ""}: write it as a link to the ADR file, so a renumbering breaks the check and not the reader`
          ),
        ]
  );

const checkAdrTable = (context: LineContext): DocProblem[] =>
  /\/adr\/[^/]+\.md$/u.test(context.file) &&
  bareTableAdrPattern.test(context.text)
    ? [
        problemAt(
          context,
          "bare ADR number in a table cell: write it as a link to the ADR file"
        ),
      ]
    : [];

const checkLine = (
  file: string,
  line: string,
  lineNumber: number,
  exists: Exists
): DocProblem[] => {
  const context = { file, line: lineNumber, text: stripCode(line) };
  const links = [...context.text.matchAll(linkPattern)];

  const linkedSpans = links.map(
    (match) => [match.index, match.index + match[0].length] as const
  );

  return [
    ...links.flatMap((match) =>
      checkLink(context, match.groups?.text ?? "", match.groups?.target ?? "", exists)
    ),
    ...checkBareAdrs(context, linkedSpans),
    ...checkAdrTable(context),
  ];
};

export const checkMarkdown = (
  file: string,
  content: string,
  exists: Exists
): DocProblem[] => {
  let inFence = false;

  return content.split("\n").flatMap((line, index) => {
    if (line.trimStart().startsWith("```")) {
      inFence = !inFence;

      return [];
    }

    return inFence ? [] : checkLine(file, line, index + 1, exists);
  });
};

export const isCheckedDoc = (file: string) =>
  file.endsWith(".md") &&
  !file.endsWith("CHANGELOG.md") &&
  !file
    .split("/")
    .some(
      (segment, index) =>
        segment === "node_modules" ||
        (index === 0 && (segment === "repos" || segment.startsWith(".")))
    );

interface SkillLayout {
  readonly agentsSkills: readonly string[];
  readonly lockedSkills: readonly string[];
  readonly claudeSkillsDirLink: string | undefined;
  readonly claudeSkillLinks: ReadonlyMap<string, string | undefined>;
}

const SKILLS_DIR_LINK = "../.agents/skills";

export const checkSkillLayout = (layout: SkillLayout): string[] => {
  const problems: string[] = [];
  const present = new Set(layout.agentsSkills);

  for (const skill of layout.lockedSkills) {
    if (!present.has(skill)) {
      problems.push(
        `skills-lock.json lists "${skill}" but .agents/skills/${skill} does not exist`
      );
    }
  }

  if (layout.claudeSkillsDirLink !== undefined) {
    if (layout.claudeSkillsDirLink !== SKILLS_DIR_LINK) {
      problems.push(
        `.claude/skills must be a symlink to ${SKILLS_DIR_LINK} (found ${layout.claudeSkillsDirLink})`
      );
    }

    return problems;
  }

  for (const skill of layout.agentsSkills) {
    const link = layout.claudeSkillLinks.get(skill);
    const expected = `../../.agents/skills/${skill}`;

    if (link !== expected) {
      problems.push(
        `.claude/skills/${skill} must be a symlink to ${expected} (found ${link ?? "no symlink"})`
      );
    }
  }

  for (const skill of layout.claudeSkillLinks.keys()) {
    if (!present.has(skill)) {
      problems.push(
        `.claude/skills/${skill} has no source in .agents/skills/${skill}`
      );
    }
  }

  return problems;
};
