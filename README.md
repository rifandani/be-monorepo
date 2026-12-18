# be-monorepo

[![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/rifandani/be-monorepo)

## 🏁 Getting Started

Open your agent and run: `/getting-started set up this repo`

## Maintenance

- /improve-codebase-architecture

## 🗒️ Notes

- We have adjusted `/tdd` skills from original Matt Pocock's
- The k6 skills other than `/k6` are Manual Skills (see the [engineering glossary](docs/GLOSSARY.md)): start with the Router Skill, `/k6`. `/javascript-testing-expert` is also manual, because a comparison in fe-monorepo showed no better results with it. `bun bump:skills` keeps them manual
- Our custom skills are: `/bump-deps`, `/delete-wt`, `/getting-started`, `/release`, `/settle-pr`, `/upkeep-agent-docs`, `/upkeep-implicit-state-machine`, `/upkeep-lint-suppressions`, `/upkeep-storage-space`, `/upkeep-warning-logs`, `/wt`
- Don't forget to sync local env and CI env

## 📱 Apps

- [@workspace/hono](./apps/hono/README.md)
- [@workspace/effect](./apps/effect/README.md)

## 📦 Packages

- [@workspace/typescript-config](./packages/typescript-config/README.md)
- [@workspace/load](./packages/load/README.md)

## 📚 References

### Observability

- [Maple](https://maple.dev/docs.md) is the Telemetry Backend.
- Install it one time: `brew install Makisuo/tap/maple`.
- Start it with `bun maple:start`, and stop it with `bun maple:stop`. It listens on `http://127.0.0.1:4318`. Open the dashboard at that URL.
- Query it from a terminal or a coding agent with the `maple` CLI: `maple traces --errors --since 15m`, `maple logs --severity ERROR`, `maple diagnose @workspace/effect`.
- Production setup and agent access: [docs/observability.md](docs/observability.md).

### Security

- DAST OWASP ZAP [Tutorial](./docs/security/dast-tutorial.md) · [How-to](./docs/security/dast-how-to.md)
