import {
  afterAll,
  assert,
  beforeAll,
  beforeEach,
  describe,
  it,
} from "@effect/vitest";
import { ConfigProvider, Duration, Effect, Layer, Schema } from "effect";
import { HttpRouter, HttpServer, HttpServerResponse } from "effect/http";
import type { WideEvent } from "evlog";
import { initLoggerLayer } from "evlog/effect";

import { app, appWith } from "#app/http.ts";
import { MCP_PATH } from "#app/paths.ts";
import { LIVE_PATH, READY_PATH, STARTUP_PATH } from "#features/health/api.ts";
import { MCP_MAX_BODY } from "#server/mcp-body-limit.ts";
import { ROUTER_CONFIG } from "#server/route-match.ts";
import { timeoutFor } from "#server/timeout.ts";

const ORIGIN = "https://effect.be-monorepo.localhost";

const LIVE_VARIANTS = [
  "/health/live/",
  "/HEALTH/live",
  "/health//live",
  "/health/%6Cive",
] as const;

const MCP_VARIANTS = ["/mcp/", "/MCP", "//mcp", "/m%63p"] as const;

const events: WideEvent[] = [];

const idle = HttpRouter.toWebHandler(
  app.pipe(
    Layer.provide([
      HttpServer.layerServices,
      ConfigProvider.layer(
        ConfigProvider.fromEnvRecord({ APP_URL: `${ORIGIN}/` })
      ),
      initLoggerLayer({
        drain: (context) => {
          events.push(context.event);
        },
        silent: true,
      }),
    ])
  ),
  { disableLogger: true, routerConfig: ROUTER_CONFIG }
);

const entered = Promise.withResolvers<boolean>();
const release = Promise.withResolvers<boolean>();

const full = HttpRouter.toWebHandler(
  Layer.mergeAll(
    appWith({ timeout: timeoutFor(Duration.hours(1)) }),
    HttpRouter.add(
      "GET",
      "/held",
      Effect.promise(async () => {
        entered.resolve(true);
        await release.promise;

        return HttpServerResponse.text("done");
      })
    )
  ).pipe(
    Layer.provide([
      HttpServer.layerServices,
      ConfigProvider.layer(
        ConfigProvider.fromEnvRecord({
          APP_URL: `${ORIGIN}/`,
          MAX_IN_FLIGHT_PROBES: "1",
          MAX_IN_FLIGHT_REQUESTS: "1",
        })
      ),
    ])
  ),
  { disableLogger: true, routerConfig: ROUTER_CONFIG }
);

const get = async (path: string) =>
  idle.handler(new Request(`http://localhost${path}`));

const getWhenFull = async (path: string) =>
  full.handler(new Request(`http://localhost${path}`));

const preflight = async (path: string) =>
  idle.handler(
    new Request(`http://localhost${path}`, {
      headers: {
        "access-control-request-headers": "mcp-method",
        "access-control-request-method": "POST",
        origin: ORIGIN,
      },
      method: "OPTIONS",
    })
  );

const postTooLarge = async (path: string) =>
  idle.handler(
    new Request(`http://localhost${path}`, {
      body: " ".repeat(Number(MCP_MAX_BODY) + 1),
      headers: { "content-type": "application/json", origin: ORIGIN },
      method: "POST",
    })
  );

const allowsMcpHeaders = (response: Response) =>
  /mcp-method/iu.test(
    response.headers.get("access-control-allow-headers") ?? ""
  );

const pathLike = <const Paths extends readonly string[]>(paths: Paths) =>
  Schema.Struct({
    base: Schema.Literals(paths),
    edits: Schema.Array(
      Schema.Struct({
        at: Schema.Int,
        edit: Schema.Literals([
          "upper",
          "encode",
          "encodeLower",
          "repeatSlash",
          "replace",
        ]),
      })
    ),
    end: Schema.Literals([
      "",
      "",
      "/",
      "//",
      "?verbose=1",
      "/?verbose=1",
      "#top",
      ";v=1",
      "%3Fverbose=1",
      "%2F",
      "%",
      "/more",
      "x",
    ]),
  });

type PathLike = ReturnType<typeof pathLike>["Type"];

const hex = (char: string) =>
  `%${(char.codePointAt(0) ?? 0).toString(16).padStart(2, "0")}`;

const EDITS = {
  encode: (char: string) => hex(char).toUpperCase(),
  encodeLower: hex,
  repeatSlash: (char: string) => (char === "/" ? "//" : char),
  replace: () => "x",
  upper: (char: string) => char.toUpperCase(),
} as const;

const render = ({ base, edits, end }: PathLike): string => {
  const [root, ...chars] = base;

  for (const { at, edit } of edits) {
    const index = Math.abs(at) % chars.length;
    const char = chars[index];

    if (char?.length === 1) {
      chars[index] = EDITS[edit](char);
    }
  }

  return `${root ?? ""}${chars.join("")}${end}`;
};

describe("path policies", () => {
  let held: Promise<Response> | undefined;

  beforeAll(async () => {
    held = getWhenFull("/held");
    await entered.promise;
  });

  beforeEach(() => {
    events.length = 0;
  });

  afterAll(async () => {
    release.resolve(true);
    await held;
    await Promise.all([idle.dispose(), full.dispose()]);
  });

  it.each(LIVE_VARIANTS)("should write no Wide Event for %s", async (path) => {
    const response = await get(path);

    assert.strictEqual(response.status, 200);
    assert.deepStrictEqual(events, []);
  });

  it.each(LIVE_VARIANTS)(
    "should use the Bulkhead of the Probes for %s",
    async (path) => {
      const response = await getWhenFull(path);

      assert.strictEqual(response.status, 200);
    }
  );

  it.each(MCP_VARIANTS)(
    "should apply the MCP CORS policy to %s",
    async (path) => {
      const response = await preflight(path);

      assert.isTrue(allowsMcpHeaders(response));
    }
  );

  it.each(MCP_VARIANTS)(
    "should apply the MCP body limit to %s",
    async (path) => {
      const response = await postTooLarge(path);

      assert.strictEqual(response.status, 413);
    }
  );

  it.effect.prop(
    "should always give a path the Probe policies when the router answers it with a Probe, and never otherwise",
    [pathLike([STARTUP_PATH, LIVE_PATH, READY_PATH])],
    ([variant]) =>
      Effect.promise(async () => {
        const path = render(variant);
        events.length = 0;

        const routed = await get(path);
        const silent = events.length === 0;
        const whenFull = await getWhenFull(path);

        const isProbe = routed.status === 200;

        assert.deepStrictEqual(
          { admitted: whenFull.status !== 503, silent },
          { admitted: isProbe, silent: isProbe },
          path
        );
      })
  );

  it.effect.prop(
    "should always give a path the MCP policies when the router answers it with MCP, and never otherwise",
    [pathLike([MCP_PATH])],
    ([variant]) =>
      Effect.promise(async () => {
        const path = render(variant);

        const routed = await get(path);
        const preflighted = await preflight(path);
        const posted = await postTooLarge(path);

        const isMcp = routed.status === 405;

        assert.deepStrictEqual(
          {
            cors: allowsMcpHeaders(preflighted),
            limited: posted.status === 413,
          },
          { cors: isMcp, limited: isMcp },
          path
        );
      })
  );
});
