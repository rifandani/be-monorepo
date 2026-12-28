import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import { updateVendored } from "./update-vendored.ts";

const PREFIX = "repos/lib";

let template = "";
let folder = "";
let root = "";
let upstream = "";

const git = (cwd: string, ...args: readonly string[]): string =>
  execFileSync("git", args, { cwd, encoding: "utf-8", stdio: "pipe" }).trim();

const write = (repo: string, name: string, content: string): void => {
  const file = path.join(repo, name);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
};

const commitAll = (repo: string, message: string): string => {
  git(repo, "add", "--all");
  git(repo, "commit", "-q", "-m", message);

  return git(repo, "rev-parse", "HEAD");
};

const createRepo = (repo: string): void => {
  mkdirSync(repo);
  git(repo, "init", "-q", "-b", "main");
  git(repo, "config", "user.name", "Test");
  git(repo, "config", "user.email", "test@example.com");
};

const createTemplate = (): string => {
  const parent = mkdtempSync(path.join(tmpdir(), "update-vendored-template-"));
  const upstreamRepo = path.join(parent, "upstream");
  const rootRepo = path.join(parent, "monorepo");

  createRepo(upstreamRepo);
  write(upstreamRepo, "a.ts", "one\n");
  write(upstreamRepo, "old.ts", "old\n");
  commitAll(upstreamRepo, "upstream 1");

  createRepo(rootRepo);
  write(rootRepo, "package.json", "{}\n");
  write(rootRepo, "apps/a.ts", "app\n");
  commitAll(rootRepo, "first");

  return parent;
};

const update = (url = upstream) =>
  updateVendored({ prefix: PREFIX, repo: { branch: "main", url }, root });

const squashMergeUpdate = (): void => {
  git(root, "switch", "-q", "-c", "bump");
  update();
  git(root, "switch", "-q", "main");
  git(root, "merge", "-q", "--squash", "bump");
  git(root, "commit", "-q", "-m", "chore: bump deps");
};

const state = () => ({
  head: git(root, "rev-parse", "HEAD"),
  status: git(root, "status", "--porcelain"),
});

const vendoredTree = () => git(root, "rev-parse", `HEAD:${PREFIX}`);
const upstreamTree = () => git(upstream, "rev-parse", "HEAD^{tree}");

describe(updateVendored, () => {
  beforeAll(() => {
    template = createTemplate();
  });

  beforeEach(() => {
    folder = mkdtempSync(path.join(tmpdir(), "update-vendored-"));
    cpSync(template, folder, { recursive: true });
    upstream = path.join(folder, "upstream");
    root = path.join(folder, "monorepo");
  });

  afterEach(() => {
    rmSync(folder, { force: true, recursive: true });
  });

  afterAll(() => {
    rmSync(template, { force: true, recursive: true });
  });

  it("should add a repository that is not vendored yet", () => {
    const result = update();

    expect(result.status).toBe("updated");
    expect(vendoredTree()).toBe(upstreamTree());
    expect(state().status).toBe("");
  });

  it("should update after a squash merge that lost the record of the last update", () => {
    update();
    write(upstream, "a.ts", "two\n");
    commitAll(upstream, "upstream 2");
    squashMergeUpdate();
    write(root, "apps/a.ts", "app 2\n");
    commitAll(root, "later work");
    write(upstream, "a.ts", "three\n");
    write(upstream, "new.ts", "new\n");
    rmSync(path.join(upstream, "old.ts"));
    const target = commitAll(upstream, "upstream 3");

    const result = update();

    expect(result).toStrictEqual({ status: "updated", target });
    expect(vendoredTree()).toBe(upstreamTree());
    expect(state().status).toBe("");
    expect(existsSync(path.join(root, PREFIX, "old.ts"))).toBeFalsy();
    expect(readFileSync(path.join(root, "apps/a.ts"), "utf-8")).toBe("app 2\n");
  });

  it("should make no commit when the copy is equal to upstream", () => {
    update();
    const before = state();

    const result = update();

    expect(result.status).toBe("current");
    expect(state()).toStrictEqual(before);
  });

  it("should replace a local edit of the vendored copy", () => {
    update();
    write(root, `${PREFIX}/a.ts`, "local edit\n");
    commitAll(root, "edit the copy");

    const result = update();

    expect(result.status).toBe("updated");
    expect(vendoredTree()).toBe(upstreamTree());
  });

  it("should keep a vendored file that the monorepo ignores", () => {
    write(root, ".gitignore", "dist\n");
    commitAll(root, "ignore dist");
    write(upstream, "dist/out.js", "out\n");
    commitAll(upstream, "upstream 2");

    update();

    expect(vendoredTree()).toBe(upstreamTree());
    expect(state().status).toBe("");
  });

  it("should leave out the package manifests and keep all the other files", () => {
    write(upstream, "package.json", "{}\n");
    write(upstream, "pnpm-lock.yaml", "\n");
    write(upstream, "packages/a/package.json", "{}\n");
    write(upstream, "packages/a/package.json.ts", "kept\n");
    write(upstream, "packages/a/yarn.lock", "\n");
    commitAll(upstream, "upstream 2");

    update();

    expect(
      git(root, "ls-tree", "-r", "--name-only", `HEAD:${PREFIX}`).split("\n")
    ).toStrictEqual(["a.ts", "old.ts", "packages/a/package.json.ts"]);
    expect(existsSync(path.join(root, "package.json"))).toBeTruthy();
    expect(update().status).toBe("current");
  });

  it("should refuse a working tree that is not clean and keep its changes", () => {
    write(root, "apps/a.ts", "not committed\n");
    const before = state();

    expect(() => update()).toThrow("the working tree is not clean");

    expect(state()).toStrictEqual(before);
  });

  it("should change nothing when upstream does not answer", () => {
    update();
    const before = state();

    expect(() => update(path.join(folder, "absent"))).toThrow("ls-remote");

    expect(state()).toStrictEqual(before);
  });

  it("should change nothing when upstream does not have the branch", () => {
    git(upstream, "branch", "-m", "trunk");
    const before = state();

    expect(() => update()).toThrow("cannot resolve main");

    expect(state()).toStrictEqual(before);
  });
});
