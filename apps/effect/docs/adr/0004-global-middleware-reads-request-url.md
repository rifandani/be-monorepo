---
status: accepted
---

# Global middleware reads `request.url`

The global middlewares in `apps/effect/src/server` read `HttpServerRequest.url`, not `originalUrl`. What they do with it depends on the question:

- **Which route is this?** `matchRoutes` (`route-match.ts`) answers it. It uses `FindMyWay`, the matcher of the platform router, with the same `ROUTER_CONFIG` that `main.ts` gives to the app router. Probe Silence, Admission Control, the MCP CORS policy and the MCP body limit use it.
- **What is the `location` of a Refusal?** `pathOf` (`not-found.ts`) removes the query and the fragment. It is for text in a response, never for a decision.
- **Which language does the query ask for?** `queryLanguage` (`language.ts`) reads the query.

Each obvious alternative is wrong in a way that most tests do not find.

An earlier version of this ADR said that no platform call can replace the hand-written path function. That was wrong for route decisions. The policies compared `pathOf(request.url)` with the exact Probe path, but the router also accepts `/health/live/`, `/HEALTH/live`, `/health//live`, `/health/%6Cive` and `/health/live;v=1`. Each one answered `200`, wrote a Wide Event and took a request slot.

## Why not `new URL(request.originalUrl)`

`originalUrl` is different on the two transports. From a web `Request` (`HttpRouter.toWebHandler`, which most tests use) it is an absolute URL. Under `NodeHttpServer` it is a bare path, so `new URL` throws `TypeError: Invalid URL`. `language.ts` had this defect once. All tests in `tests/app.test.ts` passed, and each request in `tests/platform.test.ts` got a 500. The error handler hides the detail of a Defect on purpose, so in production the server answers 500 to each request with no message.

`request.url` is a path with its query on both transports, and `URLSearchParams` needs no host.

## Why not the framework helpers

- **`ParsedSearchParams`**: `HttpRouter` provides it only on a matched route. A global middleware runs before the match, and must also act on a 404.
- **`HttpMiddleware.searchParamsParser`**: it calls `new URL(request.originalUrl)`, which is the defect above, inside framework code.
- **`layerTracerDisabledForUrls`**: it compares the full URL with its query, so `/health/live?x=1` escapes the exclusion. `matchRoutes` ignores the query and the fragment, as the router does.
- **`FindMyWay.strictConfig`**: the router would refuse the variants, so one exact comparison would be sufficient. But a client that sends a trailing slash today would get a 404.

## Consequences

- A policy for a path uses `matchRoutes` with `request.url`. The lint rule `io-boundary/no-request-url-comparison` rejects a direct comparison. It follows the request from `HttpServerRequest`, a `const` and `pathOf`. It does not see a comparison inside a function that gets the URL as a parameter. The properties in `tests/path-policies.test.ts` are the guard for that: for each generated path, the policy must agree with the router.
- `matchRoutes` looks at the path and not at the method. A `POST` to a Probe path gets the Probe policies, although the router answers `404`.
- To change how the router reads a path, change `ROUTER_CONFIG`. Do not give `routerConfig` to the router in a different place.
- `pathOf` and `queryLanguage` stay hand-written.
- `tests/platform.test.ts` is the only suite that runs the app on a real socket, and the only one that can find this class of defect. Do not remove cases from it because `tests/app.test.ts` covers the same routes.
- If a new Effect release makes `originalUrl` absolute under Node, open this decision again. Check the vendored source, not the release notes.
