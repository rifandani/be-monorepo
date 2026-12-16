## Language

Always talk in ASD-STE100 Simplified Technical English.

## Product

Read [product.md](product.md) before you plan, scope or triage a feature.

## Vendored repositories

`repos/` holds the source of libraries that this repo uses. Before you use a library API, read its source, tests and agent guide (LLMS.md, AGENTS.md) there, not your memory. Do not edit `repos/` unless the user asks.

## Docs

- Domain terms: [GLOSSARY-MAP.md](GLOSSARY-MAP.md). Use its terms in names, tests and issues.
- Decisions: `docs/adr/` and `<workspace>/docs/adr/`. If your change contradicts an ADR, say so.
- Issues: GitHub Issues through `gh` ([docs/agents/issue-tracker.md](docs/agents/issue-tracker.md)).

## Checks

Before you write or change a test, call the Skill tool for its workspace:

- `apps/effect`: `effect`, then read its `references/TESTING.md`.
- `apps/hono`, `scripts`, `tools/lint`: `javascript-testing-expert`.

For a property test, also read [ADR-0005](docs/adr/0005-property-based-tests.md). It selects the property engine and the test API of each workspace, and it overrides the skills.

A fix for a reproduced bug starts with a failing regression test in the same PR: see [Reproduced bugs become regression tests](docs/adr/0001-unit-tests-are-pure-module-logic-and-api-routes-only.md#reproduced-bugs-become-regression-tests) in [ADR-0001](docs/adr/0001-unit-tests-are-pure-module-logic-and-api-routes-only.md).
