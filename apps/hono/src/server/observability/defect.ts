import { trace } from "@opentelemetry/api";
import { createLogger, EvlogError, parseError } from "evlog";
import { HTTPException } from "hono/http-exception";
import { HTTPError, TimeoutError } from "ky";
import { match, P } from "ts-pattern";
import { ZodError } from "zod";

import { HTTP_STATUS_CODES } from "#shared/constants/http.ts";
import { failureClass } from "#shared/utils/failure-class.ts";

type DefectDetails = Readonly<Record<string, string | number | boolean>>;

const statusOf = (cause: Error): number =>
  match(cause)
    .with(P.instanceOf(ZodError), () => HTTP_STATUS_CODES.BAD_REQUEST)
    .with(P.instanceOf(HTTPError), () => HTTP_STATUS_CODES.BAD_GATEWAY)
    .with(P.instanceOf(TimeoutError), () => HTTP_STATUS_CODES.GATEWAY_TIMEOUT)
    .with(P.instanceOf(HTTPException), (exception) => exception.status)
    .with(
      P.instanceOf(EvlogError),
      (evlogError) => parseError(evlogError).status
    )
    .otherwise(() => HTTP_STATUS_CODES.INTERNAL_SERVER_ERROR);

export const isExpectedFailure = (cause: Error): boolean =>
  failureClass(statusOf(cause)) !== "defect";

const asError = (cause: unknown): Error =>
  cause instanceof Error ? cause : new Error(String(cause));

export const reportDefect = (
  name: string,
  cause: unknown,
  details: DefectDetails = {}
): void => {
  const error = asError(cause);

  if (isExpectedFailure(error)) {
    return;
  }

  trace.getActiveSpan()?.recordException(error);

  const event = createLogger({ defect: { ...details, name } });
  event.error(error);
  event.emit();
};

type DefectListener = (cause: unknown) => void;

type ProcessDefectEvent = "uncaughtException" | "unhandledRejection";

export interface ProcessEvents {
  readonly on: (event: ProcessDefectEvent, listener: DefectListener) => void;
}

export const reportProcessDefects = (
  events: ProcessEvents,
  afterReport: () => void
): void => {
  const reportAs =
    (name: string): DefectListener =>
    (cause) => {
      reportDefect(name, cause);
      afterReport();
    };

  events.on("uncaughtException", reportAs("uncaught-exception"));
  events.on("unhandledRejection", reportAs("unhandled-rejection"));
};
