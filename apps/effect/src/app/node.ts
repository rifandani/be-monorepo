import { createServer } from "node:http";

import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";

import { PORT } from "#shared/config.ts";

import { launch } from "./main.ts";

NodeRuntime.runMain(
  launch(NodeHttpServer.layerConfig(createServer, { port: PORT }))
);
