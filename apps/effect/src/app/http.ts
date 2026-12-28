import { Effect, Layer } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { HttpApiBuilder, HttpApiScalar } from "effect/http-api";

import { OPENAPI_PATH, REFERENCE_PATH } from "#features/discovery/api.ts";
import { DISCOVERY_CACHE_CONTROL } from "#features/discovery/documents.ts";
import { Health } from "#features/health/service.ts";

import { Api } from "./api.ts";
import type { Overrides } from "./chain.ts";
import { chain } from "./chain.ts";
import { discoveryHandlers } from "./discovery.ts";
import { healthHandlers } from "./health.ts";
import { mcpHealth } from "./mcp.ts";

const cachedReference = HttpRouter.middleware((httpEffect) =>
  Effect.map(
    httpEffect,
    HttpServerResponse.setHeader("cache-control", DISCOVERY_CACHE_CONTROL)
  )
).layer;

export const appWith = (overrides: Overrides, health = Health.layer) =>
  Layer.mergeAll(
    HttpApiBuilder.layer(Api, { openapiPath: OPENAPI_PATH }).pipe(
      Layer.provide([healthHandlers, discoveryHandlers])
    ),
    HttpApiScalar.layer(Api, { path: REFERENCE_PATH }).pipe(
      Layer.provide(cachedReference)
    ),
    mcpHealth,
    chain(overrides)
  ).pipe(Layer.provide(health));

export const app = appWith({});
