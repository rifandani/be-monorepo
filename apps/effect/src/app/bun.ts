import { BunHttpServer, BunRuntime } from "@effect/platform-bun";

import { PORT } from "#shared/config.ts";

import { launch } from "./main.ts";

BunRuntime.runMain(launch(BunHttpServer.layerConfig({ port: PORT })));
