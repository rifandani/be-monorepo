---
status: accepted
---

# Global middleware reads `request.url`

The global middlewares in `apps/effect/src/server` read `HttpServerRequest.url` and parse it themselves (`pathOf` in `probes.ts`, `queryLanguage` in `language.ts`). Each obvious alternative is wrong in a way that most tests do not find.

## Why not `new URL(request.originalUrl)`

`originalUrl` is different on the two transports. From a web `Request` (`HttpRouter.toWebHandler`, which most tests use) it is an absolute URL. Under `NodeHttpServer` it is a bare path, so `new URL` throws `TypeError: Invalid URL`. `language.ts` had this defect once. All tests in `tests/app.test.ts` passed, and each request in `tests/platform.test.ts` got a 500. The error handler hides the detail of a Defect on purpose, so in production the server answers 500 to each request with no message.

`request.url` is a path with its query on both transports, and `URLSearchParams` needs no host.

## Why not the framework helpers

- **`ParsedSearchParams`**: `HttpRouter` provides it only on a matched route. A global middleware runs before the match, and must also act on a 404.
- **`HttpMiddleware.searchParamsParser`**: it calls `new URL(request.originalUrl)`, which is the defect above, inside framework code.
- **`layerTracerDisabledForUrls`**: it compares the full URL with its query, so `/health/live?x=1` escapes the exclusion. `pathOf` removes the query and fragment first.

## Consequences

- `pathOf` and `queryLanguage` stay hand-written. No platform call can replace them.
- `tests/platform.test.ts` is the only suite that runs the app on a real socket, and the only one that can find this class of defect. Do not remove cases from it because `tests/app.test.ts` covers the same routes.
- If a new Effect release makes `originalUrl` absolute under Node, open this decision again. Check the vendored source, not the release notes.
