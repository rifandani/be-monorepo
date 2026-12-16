import { RuleTester } from "oxlint/plugins-dev";

import { noRequestUrlComparison } from "./no-request-url-comparison.ts";

const tester = new RuleTester({
  languageOptions: { parserOptions: { lang: "ts" } },
});

const IMPORTS =
  'import { HttpMiddleware, HttpServerRequest } from "effect/http";';

const inMiddleware = (body: string) =>
  `${IMPORTS} Effect.flatMap(HttpServerRequest.HttpServerRequest, (request) => { ${body} });`;

const reported = (code: string) => ({
  code,
  errors: [{ messageId: "requestUrlComparison" }],
});

tester.run("io-boundary/no-request-url-comparison", noRequestUrlComparison, {
  valid: [
    inMiddleware("return matchesProbe(request.url) ? quiet : httpEffect;"),
    inMiddleware('return request.method === "POST";'),
    inMiddleware("return { location: pathOf(request.url) };"),
    inMiddleware('return queryLanguage(request.url) === "id";'),
    inMiddleware('return request.url.includes("?");'),
    inMiddleware('return request.url.split("?")[1] === "lang=id";'),
    inMiddleware('return other.url === "/mcp";'),
    'const request = new Request("http://localhost"); request.url === "/mcp";',
    'const matches = (request) => request.url === "/mcp";',
    'import { HttpServerRequest } from "./fake.ts"; Effect.flatMap(HttpServerRequest.HttpServerRequest, (request) => request.url === "/mcp");',
    `${IMPORTS} Effect.flatMap(Outbound, (request) => request.url === "/mcp");`,
  ],
  invalid: [
    reported(inMiddleware('return request.url === "/mcp";')),
    reported(inMiddleware('return "/mcp" !== request.url;')),
    reported(inMiddleware('return request["url"] === "/mcp";')),
    reported(inMiddleware('return request.originalUrl === "/mcp";')),
    reported(inMiddleware('return pathOf(request.url) === "/mcp";')),
    reported(
      inMiddleware("const path = pathOf(request.url); return paths.has(path);")
    ),
    reported(inMiddleware("return paths.includes(request.url);")),
    reported(inMiddleware("return PROBE.test(request.url);")),
    reported(inMiddleware('return request.url.startsWith("/health");')),
    reported(inMiddleware('return request.url.includes("/health");')),
    reported(inMiddleware('return request.url.toLowerCase() === "/mcp";')),
    reported(inMiddleware('return request.url.split("?")[0] === "/mcp";')),
    reported(inMiddleware('switch (request.url) { case "/mcp": return 1; }')),
    reported(
      `${IMPORTS} HttpServerRequest.HttpServerRequest.pipe(Effect.flatMap((request) => request.url === "/mcp"));`
    ),
    reported(
      `${IMPORTS} Effect.gen(function* () { const request = yield* HttpServerRequest.HttpServerRequest; return request.url === "/mcp"; });`
    ),
    reported(
      `${IMPORTS} Layer.succeed(HttpMiddleware.TracerDisabledWhen)((request) => request.url === "/health/live");`
    ),
  ],
});
