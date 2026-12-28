import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export interface VendoredRepo {
  readonly url: string;
  readonly branch: string;
}

interface UpdateRequest {
  readonly root: string;
  readonly prefix: string;
  readonly repo: VendoredRepo;
}

interface UpdateResult {
  readonly status: "current" | "updated";
  readonly target: string;
}

const PACKAGE_MANIFESTS = [
  "bun.lock",
  "bun.lockb",
  "npm-shrinkwrap.json",
  "package-lock.json",
  "package.json",
  "pnpm-lock.yaml",
  "yarn.lock",
] as const;

type Git = (args: readonly string[], indexFile?: string) => string;

const gitIn =
  (root: string): Git =>
  (args, indexFile) => {
    const result = spawnSync("git", args, {
      cwd: root,
      encoding: "utf-8",
      env:
        indexFile === undefined
          ? process.env
          : { ...process.env, GIT_INDEX_FILE: indexFile },
      maxBuffer: 64 * 1024 * 1024,
    });

    if (result.status !== 0) {
      throw new Error(`git ${args.join(" ")} failed\n${result.stderr}`);
    }

    return result.stdout.trim();
  };

const resolveUpstream = (git: Git, { branch, url }: VendoredRepo): string => {
  const ref = git(["ls-remote", url, `refs/heads/${branch}`]);
  const hash = ref.replace(/\s.*$/su, "");

  if (hash === "") {
    throw new Error(`cannot resolve ${branch} on ${url}`);
  }

  return hash;
};

const replaceFolder = (git: Git, prefix: string, target: string): string => {
  const folder = mkdtempSync(path.join(tmpdir(), "repos-update-"));
  const index = path.join(folder, "index");

  try {
    git(["read-tree", "HEAD"], index);
    git(
      ["rm", "-r", "-q", "--cached", "--ignore-unmatch", "--", prefix],
      index
    );
    git(["read-tree", `--prefix=${prefix}/`, target], index);
    git(
      [
        "rm",
        "-r",
        "-q",
        "--cached",
        "--ignore-unmatch",
        "--",
        ...PACKAGE_MANIFESTS.map((name) => `:(glob)${prefix}/**/${name}`),
      ],
      index
    );

    return git(["write-tree"], index);
  } finally {
    rmSync(folder, { force: true, recursive: true });
  }
};

export const updateVendored = ({
  prefix,
  repo,
  root,
}: UpdateRequest): UpdateResult => {
  const git = gitIn(root);

  if (git(["status", "--porcelain"]) !== "") {
    throw new Error(
      "the working tree is not clean. Commit or stash your changes first."
    );
  }

  const target = resolveUpstream(git, repo);
  git(["fetch", "-q", "--no-tags", repo.url, target]);

  const tree = replaceFolder(git, prefix, target);

  if (tree === git(["rev-parse", "HEAD^{tree}"])) {
    return { status: "current", target };
  }

  const commit = git([
    "commit-tree",
    tree,
    "-p",
    "HEAD",
    "-m",
    `chore(repos): update ${prefix} to ${target.slice(0, 10)}`,
    "-m",
    `Upstream: ${repo.url} ${target}`,
  ]);

  git(["merge", "-q", "--ff-only", commit]);

  return { status: "updated", target };
};
