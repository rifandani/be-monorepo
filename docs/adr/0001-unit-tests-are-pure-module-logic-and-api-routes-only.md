---
status: accepted
---

# Unit tests are pure module logic and api routes

Automated tests cover two things. **Pure module logic** is self-contained functions, called directly with real inputs, in colocated `src/**/*.test.ts` files. **Api routes** are `apps/*/tests/*.test.ts`, which drive the real app with no mocks. Thin wrappers, declarative data and type-only modules have no tests, because a mock at the module boundary proves nothing about them.

`bun run test:cov` fails when one file is below **90%** on lines, functions, branches or statements (`thresholds.perFile`). A file with good coverage cannot hide a file with no tests.

## Fakes

**Network Boundary** and **Module Boundary** are defined in [`docs/GLOSSARY.md`](../GLOSSARY.md). If the subject under test builds or parses an HTTP request, fake at the Network Boundary with MSW, so that the real client, the real URL and the real schema parse run. Otherwise fake at the Module Boundary. Do not mix the two in one file.

- Do not make fixtures from the schema that the code parses with. Such a fixture can never fail the parse. Add a test with a 200 response that breaks the schema.
- Do not call `expect()` in an MSW resolver. A resolver that throws becomes a 500 response, and the report shows the 500, not the assertion. Keep the request in the resolver and assert after the `await`.

## Pure cores

**Middleware and handlers read input, call a pure function for the decision, and do the side effect.** The pure function is in the same zone, and unit tests and property tests ([ADR-0005](./0005-property-based-tests.md)) cover it. A decision inside a middleware depends on the request and on time, so each case needs a route test. The route test then checks only the wiring. Examples: `readFromHeaders` in `apps/hono/src/server/client-address.ts`, `isCrossSiteFormPost` in `apps/effect/src/server/csrf.ts`.

## Api route idioms

In `apps/effect`, the three idioms find different defects:

- `HttpApiTest.groups` builds the routes from the api description. Use it for endpoint behaviour. It cannot see where the app mounts a route.
- `HttpRouter.toWebHandler` drives the composed layer. Use it for mount points.
- `NodeHttpServer.layerTest` binds a real socket. Use it for each middleware that reads a field of the request: under Node, `originalUrl` is a bare path, and the two other idioms give an absolute URL ([`apps/effect` ADR-0004](../../apps/effect/docs/adr/0004-global-middleware-reads-request-url.md)).

Each operation that accepts input declares its `400` response in OpenAPI. The document is made at runtime, so no lint rule can see it. A route test in each app walks the document with `findInputOperationsWithout400` (`vitest.openapi.ts`).

## The coverage gate

`coverage.include` is every source file of the apps, and the pure modules of `scripts/` and `tools/lint`. Thus a new app file counts when it lands: it must have a test or a row in `coverage.exclude`. Each exclusion is declarative data or config, a type-only module, a file that does its work (starts a server or an SDK, runs a script) when it is imported, or database code that needs Postgres.

One exclusion is there only because infrastructure is missing: `apps/hono/src/server/middleware/auth.ts`. Its signed-in branch needs a real session row, and CI has no Postgres. **When CI gets a database, remove the exclusion** and test both branches.

Do not use `/* v8 ignore */`. Write code that has no branch that no input can reach. For example, under `noUncheckedIndexedAccess`, `split(",")[0] ?? ""` adds such a branch, so use a `replace` or `slice` in its place.

### What the gate does not ask

Coverage measures what ran, not what a test checked. A global middleware can show 100% because other tests run through it, while no test checks what it does. Thus each global middleware needs an assertion through a request. In `apps/effect` these are in `tests/middleware.test.ts`, and `tests/nesting.test.ts` checks what a response that never got to the router carries.

## Testing ladder

Name the failure before you select the check. The rungs go from the cheapest and earliest check to the slowest:

1. **Lint**: code shape (oxlint with the rules in `tools/lint`, fallow).
2. **Types**: wiring, required services and contract drift (`tsc` through `bun lint`, Freerange).
3. **Pure unit and property tests.**
4. **Route tests**, and the model test in `apps/hono/tests/auth-flow.test.ts`.
5. **Runtime integration**: a running app on a real socket (`bun verify:effect`, the `packages/load` profiles, ZAP).
6. **Deployed checks**: the same tools against a deployed URL.

**Use the lowest rung that can find the failure.** A lint rule fails on each file in the editor. A test fails only for the inputs that someone wrote. Go up a rung only when the rung below cannot see the failure. [`docs/testing.md`](../testing.md) gives the command and the CI job of each rung. Mutation testing is not a rung: it checks the tests, and it gates nothing ([ADR-0002](./0002-mutation-testing-is-advisory.md)).

### Reproduced bugs become regression tests

A reproduction that is not kept as a test is lost when the session ends.

- **A fix for a reproduced bug starts with a failing test at the lowest rung that finds it.** See the test fail before you write the fix.
- **The test is in the same PR as the fix.**
- **Keep a property counterexample as an example test with its seed** ([ADR-0005](./0005-property-based-tests.md)): the shrunk input as a literal, and the `PBT_SEED` in the test name. Keep a model-test counterexample as its command sequence.

Keep the smallest case that fails, not each step of the exploration.

## Considered options

- **Mocks at the module boundary for HTTP clients** (`vi.mock("ky")`). Rejected: the real client never runs, so a wrong prefix, header or path cannot fail a test.
- **Pure-logic tests only in `packages/*`.** Rejected: the apps also hold self-contained functions with branches that a route test cannot get to.
- **Tests of Zod schemas alone.** Rejected: such a test only shows that Zod works. The real risk is drift from the upstream service.

## Consequences

- The excluded layers have no tests on purpose. This is not a defect to repair.
- Coverage is a root-only Vitest option, so the gate runs only from the repo root, not from `bun hono test`. CI runs without shards for the same reason. If the suite becomes too slow, use blob reports and `vitest --merge-reports --coverage`.
- Reports go to `coverage/vitest`, not to `coverage`, which is for the fallow runtime sidecar. If fallow read test coverage, it would report each excluded layer as dead code.
