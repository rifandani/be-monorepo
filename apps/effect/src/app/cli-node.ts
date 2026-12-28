import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";

import { Health } from "#features/health/service.ts";

import { runCli } from "./cli.ts";

NodeRuntime.runMain(
  runCli.pipe(Effect.provide([Health.layer, NodeServices.layer]))
);
