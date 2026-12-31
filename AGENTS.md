## Language

Always talk in ASD-STE100 Simplified Technical English.

## Product

Read [product.md](product.md) before you plan, scope or triage a feature.

## Docs

- Domain terms: [GLOSSARY-MAP.md](GLOSSARY-MAP.md). Use its terms in names, tests and issues.
- Decisions: `docs/adr/` and `<workspace>/docs/adr/`. If your change contradicts an ADR, say so. When a decision changes, edit its ADR in place: keep the file name, and write no new ADR and no "superseded", even if a skill says to.
- Issues: GitHub Issues through `gh` ([docs/agents/issue-tracker.md](docs/agents/issue-tracker.md)). Run each `gh` command alone in its Bash call. In a loop, a pipe, or joined with `;` or `&&`, it runs in the sandbox and fails with an `x509` error.
- A new doc has 200 words or less. Say only what the reader must do or decide. Link to the code or config for the rest.

## Checks

- After each edit, run `bun run test --since-last-run`. If it finds no changed files, or you changed a file that is not code, run `bun run test`.
- Use `bun run test --last-failed` only to retry a known failure.

## Dependencies

- To fix an advisory, raise the package in `package.json`. If it is a transitive package, add the fixed version to `overrides`. Then run `bun install`. Never edit `bun.lock` by hand, and never leave the fix only in `bun.lock`.
