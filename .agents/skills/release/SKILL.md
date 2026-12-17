---
name: release
description: Cut a monorepo release — version via Changesets, mirror root, release PR, tag the squash commit, confirm GitHub Release.
disable-model-invocation: true
---

# Release

Cut a **release** in two phases. **Prepare**: consume pending changesets, bump the fixed workspace group in lockstep, mirror the root version, open the **release PR**. **Publish**, after the maintainer merges it: annotated-tag the squash commit on `main`, push only the tag, confirm the GitHub Release.

A ruleset on `main` requires a PR with green CI and Security jobs, so each commit reaches `main` through a PR.

Changeset *authoring* is out of scope — the human already ran `bun cs` (always selecting every `@workspace/*` package). This skill owns the mechanical cut only.

## Fixed group (hard gate)

`.changeset/config.json` must list exactly this `fixed` group (order irrelevant):

- `@workspace/hono`
- `@workspace/effect`
- `@workspace/typescript-config`

Abort if missing or incomplete. Do not rewrite the config.

## Resume

The merge can occur in a different session, so find the phase first. Run `git fetch origin --tags`, then read `current` from root `package.json` on `origin/main` (`git show origin/main:package.json`). Take the first row that matches:

| State | Continue at |
| --- | --- |
| `origin` has no tag `v{current}` | Step 7, with `next` = `current` |
| GitHub has no Release for `v{current}` | Step 9, with `next` = `current` |
| An open PR has a `release/v*` head branch | Step 6 |
| A `release/v*` branch has the release commit, but no PR | Step 5 |
| None of these | Step 1 |

## Prepare

### 1. Preflight

Abort unless every check passes:

- [ ] Current branch is `main`
- [ ] Working tree is clean
- [ ] `main` is up to date with `origin/main`
- [ ] ≥1 pending changeset under `.changeset/` (`.md` files other than README; not only `config.json`)
- [ ] `fixed` hard gate above passes

**Done when:** every box above is checked.

### 2. Version

Run `bun cs:v`.

**Done when:** pending changeset files are consumed, each fixed package's `package.json` `version` equals the same `next`, and each of `apps/*`, and `packages/*` has a `CHANGELOG.md` whose newest heading includes `next`.

### 3. Mirror root

Set root `package.json` `"version"` to `next`. Do not create a root `CHANGELOG.md`.

**Done when:** root `version === next` and matches the three fixed packages.

### 4. Commit on the release branch

Confirm that tag `v{next}` does not exist locally or on `origin`. Then run `git switch -c "release/v{next}"`, which keeps the changes of steps 2 and 3. Stage version bumps + CHANGELOGs + root `package.json` + the consumed changeset files. Commit:

```text
chore: release v{next}
```

**Done when:** the tag is free, and that commit is the only commit between `origin/main` and `release/v{next}` and contains only release artifacts.

### 5. Open the release PR

```bash
git push -u origin "release/v{next}"
gh pr create --base main --head "release/v{next}" --title "chore: release v{next}" --body-file <file>
```

Write the body with the `pr` skill.

**Done when:** the PR is open against `main`.

### 6. Hand over for the merge

The maintainer merges the release PR. Report its URL and the state of its checks (`gh pr checks`), say that a changeset merged before it would miss this CHANGELOG, and say that `/release` continues after the merge. Then end the turn.

**Done when:** the PR is merged. If it is still open, the report is the result of this session: the release is not finished.

## Publish

### 7. Tag the squash commit

Get the squash commit from the merged PR:

```bash
gh pr list --state merged --head "release/v{next}" --json number,mergeCommit
```

Abort unless every check passes for that commit, `{sha}`:

- [ ] Exactly one merged PR matches
- [ ] `git merge-base --is-ancestor {sha} origin/main` succeeds
- [ ] Root `package.json` and the three fixed packages at `{sha}` all have version `next`
- [ ] `.changeset/` at `{sha}` has no pending changeset. If it has one, ask the maintainer: the tag would include a change that its CHANGELOG does not list
- [ ] Tag `v{next}` does not exist on `origin`, and a local `v{next}` is absent or already an annotated tag on `{sha}`

Name `{sha}` in the command, because `main` can have newer commits:

```bash
git tag -a "v{next}" -m "v{next}" {sha}
```

**Done when:** annotated tag `v{next}` points at the squash commit.

### 8. Push the tag

Push only the tag. It starts `release.yml`.

```bash
git push origin "refs/tags/v{next}"
```

**Done when:** `git ls-remote origin "refs/tags/v{next}^{}"` prints `{sha}`.

### 9. Confirm GitHub Release

Poll until `gh release view "v{next}"` succeeds, up to ~2 minutes.

**Done when:** the GitHub Release for `v{next}` exists. If the poll times out, report tag push succeeded and Release still pending — do not claim the release finished.
