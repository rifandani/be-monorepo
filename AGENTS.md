## Language

Always talk in ASD-STE100 Simplified Technical English.

## Product

Read [product.md](product.md) before you plan, scope or triage a feature.

## Docs

- Domain terms: [GLOSSARY-MAP.md](GLOSSARY-MAP.md). Use its terms in names, tests and issues.
- Decisions: `docs/adr/` and `<workspace>/docs/adr/`. If your change contradicts an ADR, say so.
- Issues: GitHub Issues through `gh` ([docs/agents/issue-tracker.md](docs/agents/issue-tracker.md)). Run each `gh` command alone: in a loop, a pipe, or joined with `;` or `&&`.

## Checks

- After each edit, run `bun run test --since-last-run`. If it finds no changed files, or you changed a file that is not code, run `bun run test`.
- Use `bun run test --last-failed` only to retry a known failure.
