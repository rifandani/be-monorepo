import type { Schema } from "effect";

export type ExpectedHeader = string | RegExp | null;

export interface RequestCase {
  readonly name?: string;
  readonly isReadOnly?: boolean;
  readonly request: {
    readonly method: "DELETE" | "GET" | "HEAD" | "OPTIONS" | "POST";
    readonly path: `/${string}`;
    readonly headers?: Readonly<Record<string, string>>;
    readonly body?: string;
  };
  readonly expected: {
    readonly status: number;
    readonly headers?: Readonly<Record<string, ExpectedHeader>>;
    readonly body?: Schema.Json;
    readonly bodyIncludes?: readonly string[];
    readonly wideEvents: number;
    readonly hasSpan: boolean;
  };
}

export interface CommandCase {
  readonly args: readonly string[];
  readonly expected: {
    readonly exitCode: number;
    readonly stdout?: string;
  };
}

export interface Surface {
  readonly name: string;
  readonly description: string;
  readonly routes: readonly string[];
  readonly requests?: (origin: string) => readonly RequestCase[];
  readonly commands?: readonly CommandCase[];
}

const HEALTHY = { checks: [], status: "ok" };
const HEALTHY_TEXT = '{"status":"ok","checks":[]}';

const RECORDED = { hasSpan: true, wideEvents: 1 };
const OTHER_ORIGIN = "https://other.example";

const PROBES: Surface = {
  name: "probes",
  description: "the Startup, Liveness and Readiness Probe, and Probe Silence",
  routes: ["GET /health/startup", "GET /health/live", "GET /health/ready"],
  requests: () => [
    {
      request: { method: "GET", path: "/health/startup" },
      expected: { status: 200, body: HEALTHY, wideEvents: 0, hasSpan: false },
    },
    {
      request: { method: "GET", path: "/health/live" },
      expected: { status: 200, body: HEALTHY, wideEvents: 0, hasSpan: false },
    },
    {
      request: { method: "GET", path: "/health/ready" },
      expected: { status: 200, body: HEALTHY, wideEvents: 0, hasSpan: true },
    },
    {
      request: { method: "GET", path: "/health/not-a-probe" },
      expected: { status: 404, ...RECORDED },
    },
  ],
};

const MCP_PATH = "/mcp";
const MCP_PROTOCOL = "2026-07-28";
const MCP_BODY_LIMIT = 16 * 1024;

const mcpRequest = (
  origin: string,
  method: string,
  tool?: string
): RequestCase["request"] => ({
  method: "POST",
  path: MCP_PATH,
  headers: {
    accept: "application/json, text/event-stream",
    "content-type": "application/json",
    "mcp-method": method,
    "mcp-protocol-version": MCP_PROTOCOL,
    origin,
    ...(tool !== undefined && { "mcp-name": tool }),
  },
  body: JSON.stringify({
    id: 1,
    jsonrpc: "2.0",
    method,
    params: {
      _meta: {
        "io.modelcontextprotocol/clientCapabilities": {},
        "io.modelcontextprotocol/protocolVersion": MCP_PROTOCOL,
      },
      ...(tool !== undefined && { arguments: {}, name: tool }),
    },
  }),
});

const mcpTool = (origin: string, tool: string): RequestCase => ({
  name: tool,
  isReadOnly: true,
  request: mcpRequest(origin, "tools/call", tool),
  expected: {
    status: 200,
    bodyIncludes: [`"structuredContent":${HEALTHY_TEXT},"isError":false`],
    ...RECORDED,
  },
});

const MCP: Surface = {
  name: "mcp",
  description: "the MCP Health Surface: its tools and its request limits",
  routes: [`POST ${MCP_PATH}`],
  requests: (origin) => [
    {
      name: "discover",
      isReadOnly: true,
      request: mcpRequest(origin, "server/discover"),
      expected: {
        status: 200,
        headers: { "mcp-session-id": null },
        bodyIncludes: [`"supportedVersions":["${MCP_PROTOCOL}"]`],
        ...RECORDED,
      },
    },
    {
      name: "list",
      isReadOnly: true,
      request: mcpRequest(origin, "tools/list"),
      expected: {
        status: 200,
        bodyIncludes: [
          '"name":"healthStartup"',
          '"name":"healthLive"',
          '"name":"healthReady"',
        ],
        ...RECORDED,
      },
    },
    mcpTool(origin, "healthStartup"),
    mcpTool(origin, "healthLive"),
    mcpTool(origin, "healthReady"),
    {
      name: "not the Allowed Origin",
      isReadOnly: true,
      request: mcpRequest(OTHER_ORIGIN, "server/discover"),
      expected: { status: 403, ...RECORDED },
    },
    {
      name: "body above the limit",
      isReadOnly: true,
      request: {
        ...mcpRequest(origin, "server/discover"),
        body: " ".repeat(MCP_BODY_LIMIT + 1),
      },
      expected: { status: 413, ...RECORDED },
    },
    {
      name: "no session to end",
      request: { method: "DELETE", path: MCP_PATH, headers: { origin } },
      expected: { status: 405, headers: { allow: "POST" }, ...RECORDED },
    },
    {
      name: "preflight",
      request: {
        method: "OPTIONS",
        path: MCP_PATH,
        headers: { "access-control-request-method": "POST", origin },
      },
      expected: {
        status: 204,
        headers: {
          "access-control-allow-headers":
            "Content-Type,Authorization,MCP-Protocol-Version,Mcp-Method,Mcp-Name",
          "access-control-allow-origin": origin,
        },
        ...RECORDED,
      },
    },
  ],
};

const CACHED = { "cache-control": "public, max-age=3600" };

const LINKSET =
  'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"';

export const OPENAPI_PATH = "/openapi";

const sharedDocument = (path: `/${string}`): RequestCase => ({
  name: "no cookie of one client in a shared cache",
  request: { method: "GET", path, headers: { "accept-language": "id" } },
  expected: {
    status: 200,
    headers: { "set-cookie": null, ...CACHED },
    ...RECORDED,
  },
});

const DISCOVERY: Surface = {
  name: "discovery",
  description:
    "the Agent Guide, the crawl rules, the API Catalog, the OpenAPI document and the reference page",
  routes: [
    "GET /llms.txt",
    "GET /robots.txt",
    "GET /.well-known/api-catalog",
    `GET ${OPENAPI_PATH}`,
    "GET /openapi/docs",
  ],
  requests: (origin) => [
    {
      request: { method: "GET", path: "/llms.txt" },
      expected: {
        status: 200,
        headers: { "content-type": "text/markdown", ...CACHED },
        bodyIncludes: [
          `](${origin}/health/startup)`,
          `](${origin}/health/live)`,
          `](${origin}/health/ready)`,
          `](${origin}${MCP_PATH})`,
        ],
        ...RECORDED,
      },
    },
    {
      request: { method: "GET", path: "/robots.txt" },
      expected: {
        status: 200,
        headers: { "content-type": "text/plain", ...CACHED },
        bodyIncludes: [
          "Content-Signal: search=yes, ai-input=yes, ai-train=no",
          "Disallow: /health/",
        ],
        ...RECORDED,
      },
    },
    {
      request: { method: "GET", path: "/.well-known/api-catalog" },
      expected: {
        status: 200,
        headers: { "content-type": LINKSET, ...CACHED },
        body: {
          linkset: [
            {
              anchor: `${origin}/`,
              describedby: [
                { href: `${origin}/llms.txt`, type: "text/markdown" },
              ],
              "service-desc": [
                {
                  href: `${origin}${OPENAPI_PATH}`,
                  type: "application/vnd.oai.openapi+json",
                },
              ],
              "service-doc": [
                { href: `${origin}/openapi/docs`, type: "text/html" },
              ],
              status: [
                { href: `${origin}/health/ready`, type: "application/json" },
              ],
            },
          ],
        },
        ...RECORDED,
      },
    },
    {
      request: { method: "HEAD", path: "/.well-known/api-catalog" },
      expected: {
        status: 200,
        headers: { "content-type": LINKSET },
        ...RECORDED,
      },
    },
    {
      request: { method: "GET", path: OPENAPI_PATH },
      expected: {
        status: 200,
        headers: { "content-type": "application/json" },
        bodyIncludes: ['"openapi":"3.1.0"', '"title":"@workspace/effect"'],
        ...RECORDED,
      },
    },
    {
      request: { method: "GET", path: "/openapi/docs" },
      expected: {
        status: 200,
        headers: { "content-type": "text/html", ...CACHED },
        bodyIncludes: [
          "<title>@workspace/effect</title>",
          'id="api-reference-container"',
        ],
        ...RECORDED,
      },
    },
    sharedDocument("/llms.txt"),
    sharedDocument("/robots.txt"),
    sharedDocument("/.well-known/api-catalog"),
  ],
};

const UNKNOWN_PATH = "/no-such-route";

const unknownRoute = (
  name: string,
  request: Omit<RequestCase["request"], "path">,
  expected: Omit<RequestCase["expected"], keyof typeof RECORDED>
): RequestCase => ({
  name,
  request: { ...request, path: UNKNOWN_PATH },
  expected: { ...expected, ...RECORDED },
});

const CHAIN_HEADERS = {
  link: '</llms.txt>; rel="describedby"; type="text/markdown", </openapi>; rel="service-desc"; type="application/vnd.oai.openapi+json", </openapi/docs>; rel="service-doc"; type="text/html", </.well-known/api-catalog>; rel="api-catalog"',
  "strict-transport-security": "max-age=15552000; includeSubDomains",
  "x-content-type-options": "nosniff",
  "x-frame-options": "SAMEORIGIN",
  "x-request-id": /^[\da-f-]{36}$/u,
};

const TIMING = /^total;dur=\d+\.\d;desc="Total Response Time"$/u;

const CHAIN: Surface = {
  name: "chain",
  description:
    "the Middleware Chain: the policies that apply to each route, also to an unknown one",
  routes: [],
  requests: (origin) => [
    unknownRoute(
      "no route",
      { method: "GET" },
      {
        status: 404,
        headers: {
          ...CHAIN_HEADERS,
          "access-control-allow-origin": origin,
          "cache-control": "no-cache, no-store, must-revalidate",
          "server-timing": TIMING,
          "set-cookie": null,
        },
        body: {
          fix: "Check the method and the path against the agent guide at /llms.txt or the OpenAPI document at /openapi.",
          location: UNKNOWN_PATH,
          message: "404 Not found",
        },
      }
    ),
    unknownRoute(
      "request ID of the client",
      { method: "GET", headers: { "x-request-id": "verify-effect-1" } },
      { status: 404, headers: { "x-request-id": "verify-effect-1" } }
    ),
    unknownRoute(
      "selected language",
      { method: "GET", headers: { "accept-language": "fr, id;q=0.5" } },
      { status: 404, headers: { "set-cookie": /^language=id;/u } }
    ),
    unknownRoute(
      "excluded language",
      { method: "GET", headers: { "accept-language": "fr, id;q=0" } },
      { status: 404, headers: { "set-cookie": null } }
    ),
    unknownRoute(
      "cross-site form",
      {
        method: "POST",
        headers: { "content-type": "text/plain", origin: OTHER_ORIGIN },
        body: "x",
      },
      {
        status: 403,
        headers: { ...CHAIN_HEADERS, "server-timing": TIMING },
        body: "Forbidden",
      }
    ),
    unknownRoute(
      "preflight",
      {
        method: "OPTIONS",
        headers: { "access-control-request-method": "GET", origin },
      },
      {
        status: 204,
        headers: {
          ...CHAIN_HEADERS,
          "access-control-allow-headers": "Content-Type,Authorization",
          "access-control-allow-origin": origin,
          "server-timing": null,
        },
      }
    ),
  ],
};

const CLI: Surface = {
  name: "cli",
  description: "the CLI Health Command, `health ready`",
  routes: [],
  commands: [
    {
      args: ["health", "ready"],
      expected: { exitCode: 0, stdout: `${HEALTHY_TEXT}\n` },
    },
    { args: ["health", "live"], expected: { exitCode: 1 } },
  ],
};

export const SURFACES: readonly Surface[] = [
  PROBES,
  MCP,
  DISCOVERY,
  CHAIN,
  CLI,
];
