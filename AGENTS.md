## Language

Always talk in ASD-STE100 Simplified Technical English.

## Product

Read [product.md](product.md) before you plan, scope or triage a feature. It gives the vision, the users, the core features, the business rules, the non-goals and the success metrics.

## Vendored Repositories

This project vendors external repositories under @repos/ for coding-agent reference.

- Use vendored repositories as read-only reference material when working with related libraries.
- Prefer examples and patterns from vendored source code over generated guesses or web search results.
- Do not edit files under @repos/ unless explicitly asked.
- Do not import from @repos/; application code should continue importing from normal package dependencies.

When working with a related library, inspect its vendored repository for idiomatic usage, tests, module structure, API design, examples, and docs. If the vendored repository contains agent-oriented guidance such as LLMS.md, AGENTS.md, or AGENT.md, read that guidance before making changes.

## Agent skills

### Issue tracker

GitHub Issues via `gh` CLI (`rifandani/be-monorepo`). See `docs/agents/issue-tracker.md`.

### Triage labels

Defaults: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Multi-context — root `GLOSSARY-MAP.md` pointing at per-package `GLOSSARY.md` files. See `docs/agents/domain.md`.

## Commands

- Run tests with `bun run test` (Vitest, one run). Do not use `bun test`: it starts the Bun test runner, which does not run these tests.
- Run app and package scripts through the workspace filters: `bun hono <script>`, `bun effect <script>`, `bun load <script>` (for example, `bun hono dev`). The root has no single `dev` script.

## Testing

When writing tests, call Skill tool with `/javascript-testing-expert`.

A fix for a reproduced bug starts with a failing regression test in the same PR: see [Reproduced bugs become regression tests](docs/adr/0001-unit-tests-are-pure-module-logic-and-api-routes-only.md#reproduced-bugs-become-regression-tests) in ADR-0001.
