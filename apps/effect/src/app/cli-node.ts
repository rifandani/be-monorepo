import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Effect } from "effect";

import { Health } from "#features/health/service.ts";

import { runCli } from "./cli.ts";

NodeRuntime.runMain(
  runCli.pipe(Effect.provide([Health.layer, NodeServices.layer]))
);
