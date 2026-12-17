import { ConfigProvider, Layer } from "effect";
import { HttpRouter, HttpServer } from "effect/http";

import { app } from "#app/http.ts";
import { ROUTER_CONFIG } from "#server/route-match.ts";

export const ALLOWED_ORIGIN = "https://effect.be-monorepo.localhost";

type Env = Readonly<Record<string, string>>;

type AppLayer = Layer.Layer<
  never,
  Layer.Error<typeof app>,
  Layer.Services<typeof app> | HttpRouter.Request<"Error", unknown>
>;

interface TestAppOptions {
  readonly disableLogger?: boolean;
  readonly env?: Env;
}

export const testConfig = (env: Env = {}) =>
  ConfigProvider.layer(
    ConfigProvider.fromEnvRecord({ APP_URL: `${ALLOWED_ORIGIN}/`, ...env })
  );

export const testApp = (
  layer: AppLayer = app,
  { disableLogger = true, env = {} }: TestAppOptions = {}
) =>
  HttpRouter.toWebHandler(
    layer.pipe(Layer.provide([HttpServer.layerServices, testConfig(env)])),
    { disableLogger, routerConfig: ROUTER_CONFIG }
  );
