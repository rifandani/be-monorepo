---
name: bump-deps
description: Update vendored subtrees, JS dependencies, and project agent skills; review breaking changes, pass checks, and hand off to commit + PR.
disable-model-invocation: true
---

# Bump deps

Leading word: **bump**. Scope is the root `bump:deps` script, the vendored subtrees under `repos/`, and all project agent skills. Keep user-global and plugin-managed skills in their own update workflows.

## 1. Sync

`main` accepts changes only through a PR. From an up-to-date `main`, run `git switch -c chore/bump-deps-<yyyy-mm-dd>`. On a branch that already holds this bump, continue there.

Pull each vendored upstream **first**: `git subtree pull` commits, so it needs the clean tree that step 2 destroys.

| prefix | remote | branch |
| --- | --- | --- |
| `repos/effect` | `https://github.com/Effect-TS/effect.git` | `main` |
| `repos/hono` | `https://github.com/honojs/hono.git` | `main` |

```bash
git subtree pull --prefix=<prefix> <remote> <branch> --squash
```

One row for each directory under `repos/`. A directory with no row means the table is stale — find the upstream, pull it, and add the row here.

A conflict here is upstream against a local edit of read-only reference files. Take upstream (`git checkout --theirs -- <prefix>`), then say so in the report.

**Done when:** the current branch is not `main`, and each directory under `repos/` is pulled — every pull either reported already up to date or wrote a squash commit.

## 2. Apply

Before updates, record the installed JS versions and inventory project skills with `npx --yes skills list`. Compare the list with `skills-lock.json`, `.agents/skills/`, and agent-specific skill directories. For each imported skill, record its source, path, version when present, and lock hash. Save local changes to imported skills for reapplication; keep repo-owned skills local.

For an imported skill missing from the lock, verify its upstream from metadata or git history. Register that skill with `npx --yes skills add <source> --skill <name> --agent <installed-agent> --yes`; repeat `--agent` for its existing agent installations. Report an unresolved source as blocked. Update existing skills only; keep the installed skill set.

Run `bun bump:deps`, then `bun i`, then `bun bump:skills`.

Then bump the node runtime: set `.node-version` to the newest release on the 26.x line (`curl -s https://nodejs.org/dist/index.json | head -c 200`). Leave `engines.node` alone — it is the support floor, not the pin.

**Done when:** dependency install and skill updates succeeded, `.node-version` is current, and every project skill is accounted for as updated, already current, repo-owned, or blocked with a reason. An unchanged version or hash is valid when already current.

## 3. Classify

Diff old → new versions and skill hashes.

- **Vendored** (each `repos/` prefix) — read the source you just pulled: its changelog, migration guide, and the API this repo calls. It beats GitHub, and it is already on disk.
- **Skills** — apply the major/minor/patch rules below when the source publishes versions. For every changed skill, also read the installed diff for changes to triggers, steps, scripts, tools, and permissions. If versions or release notes are absent, read its GitHub commit history or compare view for the changed files. A content hash is a revision, not a semantic version; inspect the diff before classifying it.
- **Major** — GitHub changelog. If the package ships an upgrade blog (Hono, Vite/Vitest, TypeScript, etc), read that too. Brief breaking changes that bite *this* repo, then continue.
- **Minor** — same, but only for the **popular** set, or a package that later fails a gate: Hono, TypeScript, Vitest, Ultracite/oxlint, Better Auth.
- **Patch** — skip notes.
- **Pre-release** — a package, or an entry point of a package, that its docs mark as beta, unstable or experimental. Read the changelog at each version change, also a patch, because a minor release can break it. Pin it to one exact version in all apps, with no `^`. Example: `evlog/effect` ([`apps/effect` ADR-0002](../../../apps/effect/docs/adr/0002-observability-is-an-effect-layer-not-a-preload.md)).

**Done when:** every major, popular-minor, and changed skill is accounted for — required notes or history read, relevant breaking changes described, and required code/config/instruction changes listed with source links.

## 4. Adapt

Apply the required code/config/instruction changes from step 3. Reapply local skill changes against the new upstream instructions. Update affected skill references, agent configuration, and tool commands; keep agent links pointed at the intended skill files.

**Replace, don’t decorate.** Adopt experimental APIs only when they retire a pattern this repo already has (workaround, TODO, or a config we already set). New knobs with no current use → mention in the report, leave off.

### Schema edits carry a migration

If you change `apps/hono/src/db/schema.ts`, you must also write a migration. Drizzle majors and Better Auth majors both change this file. Write the migration in the same bump.

1. Run `bun hono db:gen`. It writes the `.sql` file, the snapshot, and the journal entry. Do not edit these three files yourself.
2. Write only one migration for each bump. If this bump has a migration that you did not commit, delete its `.sql` file and its snapshot, remove its entry from `_journal.json`, then run `bun hono db:gen` again.
3. Drizzle cannot find a rename. It reads a rename as a drop and an add. Write this SQL yourself in the generated `.sql` file, after `--> statement-breakpoint`. If there is no schema difference, run `bun hono db:gen --custom` to make an empty migration.
4. For a Better Auth major, run `bun hono auth:gen`. It writes `src/db/auth-schema.ts`. Drizzle does not read that file here. Use it only as a reference: copy the changes into `schema.ts` yourself, then run `bun hono db:gen` again.

If the change makes rows incorrect, correct the data in three steps: expand, backfill, then contract. First add a column that permits null values. Then fill the column. Then make the column more strict in the next migration.

For a simple fill, write an `UPDATE` statement in the migration. If the fill needs app logic, an external call, or batches, write a script at `src/db/backfills/<migration-tag>.ts`. Use `src/db/seeds/seed-user.ts` as the model. Make the script batched, and make sure that you can run it more than one time (for example, with `WHERE col IS NULL`). Run it with `cd apps/hono && bunx dotenvx run --env-file=.env.dev -- bun <path>`, because `dotenvx` is available only in that package.

**Done when:** you did an edit for each bite, or the report tells that the bite does not apply. If you changed `schema.ts`, a second `bun hono db:gen` must report no schema changes.

## 5. Gates

Check each updated skill's frontmatter, referenced files, required tools, and agent links. Run any validation supplied by its source. Recheck project updates with `npx --yes skills check --project`; resolve failed checks and updates still available. If preserved local changes cause a hash mismatch, compare them with upstream and report the reason.

Loop until all green, in parallel/subagent:

1. `bun lint` (it also type-checks)
2. `bun test:cov`
3. Boot each app on Node and hit one route, then stop it: `bun effect node:start` → `curl localhost:$PORT/health/ready`, `bun hono node:start` → `curl localhost:$PORT/openapi`. Both must answer `200`. There is no build step to stand in for this any more — since ADR-0003 the apps run their own `.ts`, so a wrong import specifier fails at startup and gate 1 will not catch it. Run `bun maple:start` first `docs/observability.md`: after each request, `maple traces --service <app package name> --since 5m` must show its span. No test covers the OTLP export, so an `effect` or `@opentelemetry/*` bump can stop the telemetry and still pass gates 1 and 2.
4. `bun audit:sca`
5. `bun check:all`

**Done when:** all commands pass, skill validation passes, each update-check result is explained, and all blocked skills are reported.

## 6. Hand off

Report: subtrees pulled (and any conflict you resolved toward upstream), majors + popular minors, skills updated (old → new version/hash), current/local/blocked skills, source links, relevant breaking changes, code/config/instruction edits, preserved local skill changes, skill validation, experimental adoptions (and skipped knobs), and any generated migration — name it, and give the run order the user still owes against a real database (`bun hono db:migrate`, then a backfill script, then the contracting migration).

The subtree pulls are already committed on the bump branch; leave dependency, skill, and lock-file changes uncommitted. Tell the user the next step is: **check the report → commit → PR → squash merge → `/release`**. The squash message must keep the `git-subtree-dir` and `git-subtree-split` lines, because the next pull reads them from the history of `main`.

**Done when:** that report is delivered and that next-step line is spoken.
