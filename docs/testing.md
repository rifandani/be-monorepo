# Testing commands

The rungs of the testing ladder and the reason for them: [ADR-0001](adr/0001-unit-tests-are-pure-module-logic-and-api-routes-only.md#testing-ladder). Use the lowest rung that can find the failure.

| Command | Rung | In CI |
| --- | --- | --- |
| `bun lint` | 1 and 2 (`oxlint.config.ts` sets `typeCheck: true`) | `ci.yml` › lint |
| `bun run check:all`: each workspace's `check:boundaries`, then the full fallow scan | 1 | `ci.yml` › fallow runs the same two steps |
| `bun run check:health`, `check:dead-code`, `check:dupes` | 1, one part of the full fallow scan each | through `ci.yml` › fallow |
| `bun run check:security`, `check:security:survivors` | 1 | — |
| `bun run audit:sca` | 1 | `security.yml` › sca runs the same script |
| `bun typerange` | 2 | `ci.yml` › typerange |
| `bun run check:spec` | Design Specs, see [`spec-checks.md`](spec-checks.md) | `ci.yml` › spec |
| `bun run test` | 3 and 4 | — |
| `bun run test:cov` | 3 and 4, with the 90% per-file gate | `ci.yml` › unit |
| `bun run test:mutate`, `test:mutate:inc` | None. It checks the tests of 3 and 4 ([ADR-0002](adr/0002-mutation-testing-is-advisory.md)) | `mutation.yml`, manual only |
| `bun verify:effect` | 5, see [below](#verifyeffect) | `ci.yml` › verify |
| `bun load:{hono,effect}:smoke` | 5 on a local target, 6 on a deployed one | — |
| `bun load:{hono,effect}:{load,stress,spike,breakpoint}` | 5. `stress`, `spike` and `breakpoint` refuse a remote host without `--allow-remote` | — |
| `bun zap:{hono,effect}:baseline` | 5 on a local target, 6 on a deployed one | `dast.yml` › prod-baseline, each week. It skips until `PROD_HONO_URL` and `PROD_EFFECT_URL` are set |
| `bun zap:{hono,effect}:active` | 5, local targets only | — |

CI also runs checks that have no `package.json` command, all on rung 1: zizmor on the workflows, sherif on the workspace manifests, gitleaks on the history, and CodeQL with `scripts/security/sarif-severity-gate.ts`.

Nothing runs on rung 6 yet. `dast.yml` is the only deployed check, and it scans nothing until a production URL is set.

## `verify:effect`

`bun verify:effect` starts the real Node entry point of the `effect` app on a free port, checks the Probes and Probe Silence from outside, and stops the app. It needs no env file, no database and no Telemetry Backend. The exit code is not 0 when a check fails.

- **Evidence**: each run replaces `.verify-reports/effect-probes.json`. Copy the file before a fix to compare it with the run after the fix. It has the commit, the checks, and the request, the response, the trace ID and the Wide Events of each case. The values of secret headers are redacted.
- **Telemetry**: the command receives the OTLP exports of the app itself. If Maple Local runs, the command sends each export on to it, so `maple trace <trace-id>` operates.
- **Cases**: [`scripts/verify/surfaces.ts`](../scripts/verify/surfaces.ts) has the requests and the expected results as data. The case that is not a Probe must make one Wide Event. It proves that silence is not a lost export.
