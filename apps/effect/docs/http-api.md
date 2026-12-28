# HTTP API

## Source folders

The app follows the default Bulletproof boundaries. See [ADR-0004](../../../docs/adr/0004-follow-the-default-bulletproof-boundaries.md).

- `src/features/health/` owns the probe definitions, schemas, typed errors, and health service.
- `src/features/discovery/` owns the agent discovery contract (`/llms.txt`, `/robots.txt`, `/.well-known/api-catalog`) and the pure functions that write those documents and the `Link` header.
- `src/app/` combines the API groups, binds their handlers, and composes the middleware and runtime layers. It supplies the probe definitions to the server's probe policy factory.
- `src/server/` owns HTTP middleware and observability. It imports no feature code.
- `src/shared/` owns common configuration and package metadata.
- Test split (`vitest.config.ts`): `src/**` for pure modules, `tests/**` for endpoints.
- `tests/test-app.ts` builds the composed app for a route test: `testApp()` with the test config and the Allowed Origin. Pass a layer or `env` to it only for the wiring that the test changes.

## Conventions

- **A rejection is a response, not a failure.** The csrf 403 and timeout 504 are returned. A failure would add an error type to `app` and both entrypoints.
- **Per-request state is a `Context.Reference`, not a `Context.Service`.** The default value makes it readable without a requirement on every caller and test.
- **A handler can set its own `Cache-Control`.** `secureHeaders` sets `no-cache` only when the response has no `Cache-Control`. The discovery routes and the Scalar reference page use this to let caches keep them. The page includes the Scalar script (about 5 MB), so a browser downloads it a maximum of one time each hour. The language middleware sets no cookie on a response that a shared cache can keep, because the cache can give that cookie to other clients (RFC 9111, section 7.3). It runs inside `secureHeaders`, so a response with no `Cache-Control` at that point becomes `no-store` later and can keep its cookie.
- **Import each `@effect/platform-node` module by its own path**, for example `@effect/platform-node/NodeHttpServer`. Node loads all of a barrel, and this barrel loads the Redis client. A lint rule enforces this.
- **Response headers are set with `Effect.map`, which runs only on success.** Every response made on purpose is a success value, so the 404, the csrf 403 and the timeout 504 all carry the headers. A true failure carries none.

## MCP Health Surface

Connect an MCP client to `/mcp` over Streamable HTTP. Use protocol version
`2026-07-28`. Clients with only earlier protocol versions cannot connect.
The server does not keep a session between requests.

The MCP Health Surface provides three read-only tools: `healthStartup`,
`healthLive`, and `healthReady`. These tools take no arguments. They return the
same Health Report as the HTTP Probes. If a Readiness Probe fails, the tool
returns that report in a tool error. The HTTP Probe uses status 503.

A browser can send the MCP request headers from the Allowed Origin. The server
rejects an MCP POST larger than 16 KiB with status 413. The Agent Guide lists
`/mcp` as a transport link, like the OpenAPI document. The Health contract
defines the operations on both surfaces.

## CLI Health Command

Run `bun run cli health ready` in `apps/effect`. The script starts
`src/app/cli-node.ts`, which also runs on Bun. The command calls the same
readiness handler as the Readiness Probe and the MCP tool. It prints the Health
Report as JSON on stdout, with the same body as the Readiness Probe. Logs go to
stderr. The exit code is 0 when the service is ready. It is not 0 when the
report is `Unhealthy`, and not 0 for a usage error or a Defect.

The command runs the Readiness Checks in the CLI process, with the
configuration of that process. It does not ask a running service. The CLI
exports no traces or metrics.

The CLI has no `startup` or `live` command. In a CLI, these probes report on
the CLI process, not on the running service.
