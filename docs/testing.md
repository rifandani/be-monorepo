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
| `bun verify:effect <target URL>` | 6 on a deployed target, see [below](#verifyeffect) | — |
| `bun load:{hono,effect}:smoke` | 5 on a local target, 6 on a deployed one | — |
| `bun load:{hono,effect}:{load,stress,spike,breakpoint}` | 5. `stress`, `spike` and `breakpoint` refuse a remote host without `--allow-remote` | — |
| `bun zap:{hono,effect}:baseline` | 5 on a local target, 6 on a deployed one | `dast.yml` › prod-baseline, each week. It skips until `PROD_HONO_URL` and `PROD_EFFECT_URL` are set |
| `bun zap:{hono,effect}:active` | 5, local targets only | — |

CI also runs checks that have no `package.json` command, all on rung 1: zizmor on the workflows, sherif on the workspace manifests, gitleaks on the history, and CodeQL with `scripts/security/sarif-severity-gate.ts`.

Nothing runs on rung 6 yet. `dast.yml` is the only deployed check in CI, and it scans nothing until a production URL is set. To check a deployed `effect` app by hand, give its URL to `bun verify:effect`.

Vitest does not give the root options `isolate` and `pool` to the projects. Set them in the `vitest.config.ts` of each project. All the projects use `isolate: false`, thus the test files in one worker share module state.

## `verify:effect`

`bun verify:effect` starts the real Node entry point of the `effect` app on a free port, checks it from outside, and stops the app. It also runs the real CLI. It needs no env file, no database and no Telemetry Backend. The exit code is not 0 when a check fails.

| Command | Result |
| --- | --- |
| `bun verify:effect` | Checks all the surfaces and the surface map. CI runs this one |
| `bun verify:effect <surface>` | Checks only that surface: `probes`, `mcp`, `discovery`, `chain` or `cli` |
| `bun verify:effect <target URL> [surface]` | Checks an `effect` app that already runs at that URL. It starts nothing and stops nothing |
| `bun verify:effect --list` | Shows the surfaces and the routes that each one covers |

- **Verify Surfaces** (see the [glossary](GLOSSARY.md#runtime-verification)): [`scripts/verify/surfaces.ts`](../scripts/verify/surfaces.ts) has the routes, the requests and the expected results of each surface as data.
- **New route**: add it to the `routes` of a surface, with a request for it. A run of all the surfaces compares the map with the OpenAPI document of the app. It fails on a route that no surface owns, and on an owned route that no case requests. It cannot see a route that is not in the OpenAPI document, for example one from `HttpRouter.add`.
- **Target URL**: give only the origin, for example `https://effect.example.com`. It must be the Allowed Origin of the app (its `APP_URL`), because the expected headers and links contain it. Run the command from the commit that the target runs: the `commit` in the evidence is the commit of the checks, not of the target. The command sends only read-only requests to a target: `GET`, `HEAD`, `OPTIONS`, and the other cases with `isReadOnly: true` in `surfaces.ts`. It does not do the other cases, the CLI commands, or the checks of the Wide Events, the spans and the process. The evidence names each one in `skipped`, and has `"hasWideEvents": false`. The file is `.verify-reports/effect-<surface>-target.json`.
- **Evidence**: each run replaces `.verify-reports/effect-<surface>.json`, or `effect-all.json` for all the surfaces. A fix needs evidence from before and after, so copy the first file before the second run, for example `cp .verify-reports/effect-probes.json .verify-reports/effect-probes-before.json`. The file has the commit, the checks, the CLI output, and the request, the response, the trace ID and the Wide Events of each case. The values of secret headers are redacted, also where the app repeats them, and a long text is cut. A failed check of a secret header thus shows only its name.
- **Telemetry**: the command receives the OTLP exports of the app itself. If Maple Local runs, the command sends each export on to it, so `maple trace <trace-id>` operates. The requests that are not Probe calls must each make one Wide Event. This proves that Probe Silence is not a lost export.
- **Not covered**: the inbound timeout, Admission Control and an `Unhealthy` Health Report. No request from outside can cause them, so the route tests check them.
