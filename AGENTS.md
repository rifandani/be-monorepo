## Language

Always talk in ASD-STE100 Simplified Technical English.

## Product

Read [product.md](product.md) before you plan, scope or triage a feature.

## Docs

- Domain terms: [GLOSSARY-MAP.md](GLOSSARY-MAP.md). Use its terms in names, tests and issues.
- Decisions: `docs/adr/` and `<workspace>/docs/adr/`. If your change contradicts an ADR, say so.
- Issues: GitHub Issues through `gh` ([docs/agents/issue-tracker.md](docs/agents/issue-tracker.md)). Run each `gh` command alone: in a loop, a pipe, or joined with `;` or `&&`.

## Checks

- After an edit to TypeScript, run `bun run test --since-last-run`.
- The exit code 1 with `No changed files found` means that no test was selected, not that a test failed. Run `bun run test`.
- After an edit to the root `package.json` or to a file that tests read as data (`.tla`, `.cfg`, `.yml`, `env.example`), run `bun run test`.
- Use `bun run test --last-failed` only to retry a known failure.
