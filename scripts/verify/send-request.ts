import { randomBytes } from "node:crypto";

import { Option, Schema } from "effect";

import type { RequestCase } from "./surfaces.ts";
import type { Exchange } from "./verify-core.ts";

const REQUEST_LIMIT_MILLIS = 10_000;

type Answer = Pick<Exchange, "request" | "response" | "traceId">;

const parseJson = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Json),
  { errors: "all" }
);

const readBody = async (response: Response): Promise<Schema.Json> => {
  const text = await response.text();

  return response.headers.get("content-type")?.includes("json") === true
    ? Option.getOrElse(parseJson(text), () => text)
    : text;
};

const readHeaders = (headers: Headers) => {
  const cookies = headers.getSetCookie();

  return {
    ...Object.fromEntries(headers),
    ...(cookies.length > 0 && { "set-cookie": cookies.join(", ") }),
  };
};

export const sendRequest = async (
  url: string,
  { request }: RequestCase,
  signal: AbortSignal
): Promise<Answer> => {
  const traceId = randomBytes(16).toString("hex");
  const spanId = randomBytes(8).toString("hex");

  const headers = {
    ...request.headers,
    traceparent: `00-${traceId}-${spanId}-01`,
  };

  const sent = {
    request: { ...request, headers },
    traceId,
  };

  try {
    const response = await fetch(`${url}${request.path}`, {
      ...(request.body !== undefined && { body: request.body }),
      headers,
      method: request.method,
      redirect: "manual",
      signal: AbortSignal.any([
        signal,
        AbortSignal.timeout(REQUEST_LIMIT_MILLIS),
      ]),
    });

    return {
      ...sent,
      response: {
        body: await readBody(response),
        headers: readHeaders(response.headers),
        status: response.status,
      },
    };
  } catch (error) {
    console.error(
      `verify: ${request.method} ${request.path}: ${String(error)}`
    );

    return sent;
  }
};
