---
status: accepted
---

# Mutation testing is advisory

The coverage gate of [ADR-0001](./0001-unit-tests-are-pure-module-logic-and-api-routes-only.md) shows that lines ran, not that a test checked them. Mutation testing (Stryker) changes the source and examines if a test fails. It runs on demand only (`bun run test:mutate`, or the manual `mutation.yml` job), and it gates nothing. `thresholds.break` is `null`, so the run always exits 0.

## Why advisory and not a gate

- A mutation score changes when code changes shape with no change in behaviour.
- The cheapest way to make the score higher is to assert on accidents of the current code. Such tests stop safe refactors.
- A full run takes minutes, because `disableBail: true` runs each mutant against all of its tests. The report then shows which tests kill a mutant, not only that one does.

## The Mutation Scope is derived

**Mutation Scope** is defined in [`docs/GLOSSARY.md`](../GLOSSARY.md). `stryker.config.mjs` reads it from the coverage config: `coverage.include` minus `coverage.exclude`. Mutants in layers that have no tests on purpose only make noise. And when an exclusion is removed from the coverage config, the same commit adds the file to the Mutation Scope. There is no second list that can drift.

## Suppressing a mutant

- One line, with `// Stryker disable next-line <Mutator>: <reason>` as the last line before the code. Put a long reason above it. A wrapped directive points at the wrong line.
- Name the mutators. Do not use `all`.
- A reason is mandatory. The HTML report shows it.
- No `disable`/`restore` pairs, no file-scope disables, no `excludedMutations`. A range that is wider than one line is a scope decision for the coverage exclusions of [ADR-0001](./0001-unit-tests-are-pure-module-logic-and-api-routes-only.md).

## A survivor is a candidate

Run it alone before you act: `bunx stryker run --mutate "<file>:<line>:<col>-<line>:<col>"`. With `isolate: false`, test files in a worker share module state, and `related: true` changes which files load together. A machine under load can also give a false Timeout.

- **It survives again**: kill it with a test, or suppress it with a reason.
- **It is killed when it runs alone**: this is a test isolation problem, not a coverage gap.
- **A test that kills no mutant** is a candidate for removal.

## Consequences

- After a change to `coverage.include` or `coverage.exclude`, delete `coverage/stryker/incremental.json`. Stryker does not watch its config, so the cache keeps results for the old scope. Incremental runs are off by default.
- Stryker copies the working tree to a sandbox and reads only `ignorePatterns`, not `.gitignore`. Add a folder to `ignorePatterns` only when it is inert. Keep `/docs` anchored to the root: `apps/hono/docs` is read at runtime by `GET /llms-docs`. Each top-level directory symlink (for example `.claude/skills`) must be in the list, because `copyFile` fails on it with `ENOTSUP`.
- `plugins` is set explicitly. Bun installs Stryker plugins behind symlinks that the default discovery glob does not follow.
- `tsconfigFile` is empty on purpose. The Stryker TypeScript preprocessor uses an API that TypeScript 7 removed, and no tsconfig here has a relative `extends` to rewrite.
- Seeds are fixed under Stryker ([ADR-0005](./0005-property-based-tests.md)), so two reports can be compared.
