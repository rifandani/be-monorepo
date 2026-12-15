import {
  Console,
  Context,
  Data,
  Effect,
  Logger,
  Runtime,
  Schema,
} from "effect";
import { Command } from "effect/cli";
import { constant } from "effect/Function";
import { OpenApi } from "effect/http-api";

import { HEALTH_OPERATIONS, HealthApiGroup } from "#features/health/api.ts";
import { Health } from "#features/health/service.ts";
import { SERVICE_NAME, SERVICE_VERSION } from "#shared/metadata.ts";

class NotReady extends Data.TaggedError("NotReady") {
  override readonly [Runtime.errorReported] = false;
}

const { endpoint, response } = HEALTH_OPERATIONS.ready;

const encodeJson = <S extends Schema.Codec<unknown, unknown>>(schema: S) =>
  Schema.encodeEffect(Schema.fromJsonString(schema));

const encodeReport = encodeJson(response.success);

const encodeUnhealthy = encodeJson(response.error);

const ready = Command.make(
  endpoint.identifier,
  {},
  Effect.fn("Cli.healthReady")(function* healthReady() {
    const health = yield* Health;

    yield* health.ready().pipe(
      Effect.flatMap(encodeReport),
      Effect.flatMap(Console.log),
      Effect.catchTag("Unhealthy", (unhealthy) =>
        encodeUnhealthy(unhealthy).pipe(
          Effect.flatMap(Console.log),
          Effect.andThen(Effect.fail(new NotReady()))
        )
      )
    );
  })
).pipe(
  Command.withDescription(
    Context.getOrElse(endpoint.annotations, OpenApi.Description, constant(""))
  )
);

const health = Command.make(HealthApiGroup.identifier).pipe(
  Command.withSubcommands([ready])
);

const cli = Command.make(SERVICE_NAME).pipe(Command.withSubcommands([health]));

const logsToStderr = Effect.provideService(Logger.LogToStderr, true);

export const runCliWith = (args: readonly string[]) =>
  logsToStderr(Command.runWith(cli, { version: SERVICE_VERSION })(args));

export const runCli = logsToStderr(
  Command.run(cli, { version: SERVICE_VERSION })
);
