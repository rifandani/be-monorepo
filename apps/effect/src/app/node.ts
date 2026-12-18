import { createServer } from "node:http";

import { NodeHttpServer, NodeRuntime } from "@effect/platform-node";

import { PORT } from "#shared/config.ts";

import { launch } from "./main.ts";

NodeRuntime.runMain(
  launch(NodeHttpServer.layerConfig(createServer, { port: PORT }))
);
