import { isDeepStrictEqual } from "node:util";

import { Predicate } from "effect";
import type { Schema } from "effect";

import type { VerifyCase } from "./surfaces.ts";

type Headers = Readonly<Record<string, string>>;

export interface Check {
  readonly name: string;
  readonly passed: boolean;
  readonly expected: Schema.Json;
  readonly actual: Schema.Json;
}

export interface Exchange {
  readonly traceId: string;
  readonly request: {
    readonly method: string;
    readonly path: string;
    readonly headers: Headers;
  };
  readonly response?: {
    readonly status: number;
    readonly headers: Headers;
    readonly body: Schema.Json;
  };
  readonly wideEvents: readonly Schema.JsonObject[];
  readonly hasSpan: boolean;
}

export interface Run {
  readonly commit: { readonly sha: string; readonly dirty: boolean };
  readonly surface: string;
  readonly startedAt: string;
  readonly isExportedToMaple: boolean;
  readonly checks: readonly Check[];
  readonly exchanges: readonly Exchange[];
  readonly otherWideEvents: readonly Schema.JsonObject[];
  readonly appLog: readonly string[];
}

interface Evidence extends Run {
  readonly result: "pass" | "fail";
}

const NO_RESPONSE = "no response";
const REDACTED = "[redacted]";
const SHORTEST_SECRET = 8;
const LOG_LINES = 40;

const SECRET_NAME =
  /^(?!access-control-).*(?:authorization|cookie|credential|password|secret|session|signature|token|api-?key)/iu;

export const compare = (
  name: string,
  expected: Schema.Json,
  actual: Schema.Json
): Check => ({
  actual,
  expected,
  name,
  passed: isDeepStrictEqual(expected, actual),
});

export const judgeCase = (
  { request, expected }: VerifyCase,
  { response, wideEvents, hasSpan }: Exchange
): readonly Check[] => {
  const label = `${request.method} ${request.path}`;

  return [
    compare(
      `${label}: status`,
      expected.status,
      response?.status ?? NO_RESPONSE
    ),
    ...(expected.body === undefined
      ? []
      : [
          compare(
            `${label}: body`,
            expected.body,
            response === undefined ? NO_RESPONSE : response.body
          ),
        ]),
    compare(`${label}: Wide Events`, expected.wideEvents, wideEvents.length),
    compare(`${label}: exported span`, expected.hasSpan, hasSpan),
  ];
};

const secretParts = (value: string): readonly string[] => [
  value,
  value.replace(/^\S+\s+/u, ""),
  ...value
    .split(/[;,]\s*/u)
    .map((pair) => pair.slice(pair.indexOf("=") + 1).trim()),
];

const secretsOf = (exchanges: readonly Exchange[]): readonly string[] =>
  exchanges
    .flatMap(({ request, response }) => [
      ...Object.entries(request.headers),
      ...Object.entries(response?.headers ?? {}),
    ])
    .flatMap(([name, value]) =>
      SECRET_NAME.test(name) ? secretParts(value) : []
    )
    .filter((secret) => secret.length >= SHORTEST_SECRET)
    .toSorted((left, right) => right.length - left.length);

const isJsonArray = (value: Schema.Json): value is Schema.JsonArray =>
  Array.isArray(value);

const isJsonObject = (value: Schema.Json): value is Schema.JsonObject =>
  Predicate.isObject(value);

const redactorFor = (exchanges: readonly Exchange[]) => {
  const secrets = secretsOf(exchanges);

  const text = (value: string) =>
    secrets.reduce(
      (redacted, secret) => redacted.replaceAll(secret, REDACTED),
      value
    );

  const json = (value: Schema.Json): Schema.Json => {
    if (Predicate.isString(value)) {
      return text(value);
    }

    if (isJsonArray(value)) {
      return value.map(json);
    }

    return isJsonObject(value) ? object(value) : value;
  };

  const object = (value: Schema.JsonObject): Schema.JsonObject =>
    Object.fromEntries(
      Object.entries(value).map(([name, field]) => [
        name,
        Predicate.isString(field) && SECRET_NAME.test(name)
          ? REDACTED
          : json(field),
      ])
    );

  const headers = (values: Headers): Headers =>
    Object.fromEntries(
      Object.entries(values).map(([name, value]) => [
        name,
        SECRET_NAME.test(name) ? REDACTED : text(value),
      ])
    );

  return { headers, json, object, text };
};

export const toEvidence = (run: Run): Evidence => {
  const redact = redactorFor(run.exchanges);

  return {
    ...run,
    appLog: run.appLog.map(redact.text),
    checks: run.checks.map((check) => ({
      ...check,
      actual: redact.json(check.actual),
      expected: redact.json(check.expected),
    })),
    exchanges: run.exchanges.map(({ response, ...exchange }) => ({
      ...exchange,
      request: {
        ...exchange.request,
        headers: redact.headers(exchange.request.headers),
        path: redact.text(exchange.request.path),
      },
      wideEvents: exchange.wideEvents.map(redact.object),
      ...(response !== undefined && {
        response: {
          ...response,
          body: redact.json(response.body),
          headers: redact.headers(response.headers),
        },
      }),
    })),
    otherWideEvents: run.otherWideEvents.map(redact.object),
    result:
      run.checks.length > 0 && run.checks.every((check) => check.passed)
        ? "pass"
        : "fail",
  };
};

const describeCheck = ({ name, passed, expected, actual }: Check) =>
  passed
    ? `ok    ${name}`
    : `FAIL  ${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`;

export const report = ({
  appLog,
  checks,
  result,
  surface,
}: Evidence): readonly string[] => [
  ...checks.map(describeCheck),
  ...(result === "fail"
    ? ["app log:", ...appLog.slice(-LOG_LINES).map((line) => `  ${line}`)]
    : []),
  `${surface}: ${result}, ${String(checks.length)} checks, ${String(checks.filter((check) => !check.passed).length)} failed`,
];
