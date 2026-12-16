import { isDeepStrictEqual } from "node:util";

import { Predicate } from "effect";
import type { Schema } from "effect";

import { isSecretName, redactorFor, redactSecret } from "./redaction.ts";
import type { CommandCase, ExpectedHeader, RequestCase } from "./surfaces.ts";

type Headers = Readonly<Record<string, string>>;

export interface Check {
  readonly name: string;
  readonly passed: boolean;
  readonly expected: Schema.Json;
  readonly actual: Schema.Json;
}

export interface Exchange {
  readonly surface: string;
  readonly traceId: string;
  readonly request: {
    readonly method: string;
    readonly path: string;
    readonly headers: Headers;
    readonly body?: string;
  };
  readonly response?: {
    readonly status: number;
    readonly headers: Headers;
    readonly body: Schema.Json;
  };
  readonly wideEvents: readonly Schema.JsonObject[] | null;
  readonly hasSpan: boolean | null;
}

export interface SkippedCheck {
  readonly name: string;
  readonly reason: string;
}

export interface CommandRun {
  readonly surface: string;
  readonly args: readonly string[];
  readonly exitCode: number | string;
  readonly stdout: string;
  readonly stderr: string;
}

export interface Run {
  readonly commit: { readonly sha: string; readonly dirty: boolean };
  readonly surface: string;
  readonly target: string | null;
  readonly startedAt: string;
  readonly hasWideEvents: boolean;
  readonly isExportedToMaple: boolean;
  readonly checks: readonly Check[];
  readonly skipped: readonly SkippedCheck[];
  readonly exchanges: readonly Exchange[];
  readonly commands: readonly CommandRun[];
  readonly otherWideEvents: readonly Schema.JsonObject[];
  readonly appLog: readonly string[];
}

interface Evidence extends Run {
  readonly result: "pass" | "fail";
}

const NO_RESPONSE = "no response";
const LOG_LINES = 40;
const LONGEST_TEXT = 4000;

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

const compareValue = (
  name: string,
  expected: ExpectedHeader,
  actual: string | null
): Check => {
  if (!(expected instanceof RegExp)) {
    return compare(name, expected, actual);
  }

  const isMatch = actual !== null && expected.test(actual);

  return compare(name, isMatch ? actual : String(expected), actual);
};

const compareHeader = (
  label: string,
  header: string,
  expected: ExpectedHeader,
  response: Exchange["response"]
): Check => {
  const name = `${label}: header ${header}`;

  const check = compareValue(
    name,
    expected,
    response === undefined ? NO_RESPONSE : (response.headers[header] ?? null)
  );

  return isSecretName(header)
    ? {
        ...check,
        actual:
          response === undefined ? NO_RESPONSE : redactSecret(check.actual),
        expected: redactSecret(check.expected),
      }
    : check;
};

const textOf = (body: Schema.Json) =>
  Predicate.isString(body) ? body : JSON.stringify(body);

export const labelOf = ({ name, request }: RequestCase): string => {
  const route = `${request.method} ${request.path}`;

  return name === undefined ? route : `${route} (${name})`;
};

export const judgeCase = (
  verifyCase: RequestCase,
  { hasSpan, response, wideEvents }: Exchange
): readonly Check[] => {
  const { expected } = verifyCase;
  const label = labelOf(verifyCase);
  const { body, bodyIncludes } = expected;

  return [
    compare(
      `${label}: status`,
      expected.status,
      response?.status ?? NO_RESPONSE
    ),
    ...Object.entries(expected.headers ?? {}).map(([header, value]) =>
      compareHeader(label, header, value, response)
    ),
    ...(body === undefined
      ? []
      : [
          compare(
            `${label}: body`,
            body,
            response === undefined ? NO_RESPONSE : response.body
          ),
        ]),
    ...(bodyIncludes === undefined
      ? []
      : [
          compare(
            `${label}: body includes`,
            bodyIncludes,
            response === undefined
              ? NO_RESPONSE
              : bodyIncludes.filter((part) =>
                  textOf(response.body).includes(part)
                )
          ),
        ]),
    ...(wideEvents === null
      ? []
      : [
          compare(
            `${label}: Wide Events`,
            expected.wideEvents,
            wideEvents.length
          ),
        ]),
    ...(hasSpan === null
      ? []
      : [compare(`${label}: exported span`, expected.hasSpan, hasSpan)]),
  ];
};

export const judgeCommand = (
  { args, expected }: CommandCase,
  run: CommandRun
): readonly Check[] => {
  const label = args.join(" ");

  return [
    compare(`${label}: exit code`, expected.exitCode, run.exitCode),
    ...(expected.stdout === undefined
      ? []
      : [compare(`${label}: stdout`, expected.stdout, run.stdout)]),
  ];
};

const shorten = (text: string) =>
  text.length > LONGEST_TEXT
    ? `${text.slice(0, LONGEST_TEXT)}... (${String(text.length)} characters)`
    : text;

export const toEvidence = (run: Run): Evidence => {
  const redact = redactorFor(
    run.exchanges.flatMap(({ request, response }) => [
      request.headers,
      response?.headers ?? {},
    ])
  );

  const longText = (value: string) => shorten(redact.text(value));

  return {
    ...run,
    appLog: run.appLog.map(redact.text),
    checks: run.checks.map((check) => ({
      ...check,
      actual: redact.json(check.actual),
      expected: redact.json(check.expected),
      name: redact.text(check.name),
    })),
    commands: run.commands.map((command) => ({
      ...command,
      stderr: longText(command.stderr),
      stdout: longText(command.stdout),
    })),
    exchanges: run.exchanges.map(({ response, ...exchange }) => ({
      ...exchange,
      request: {
        ...exchange.request,
        headers: redact.headers(exchange.request.headers),
        path: redact.text(exchange.request.path),
        ...(exchange.request.body !== undefined && {
          body: longText(exchange.request.body),
        }),
      },
      wideEvents: exchange.wideEvents?.map(redact.object) ?? null,
      ...(response !== undefined && {
        response: {
          ...response,
          body: Predicate.isString(response.body)
            ? longText(response.body)
            : redact.json(response.body),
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
  hasWideEvents,
  result,
  skipped,
  surface,
  target,
}: Evidence): readonly string[] => [
  ...checks.map(describeCheck),
  ...skipped.map(({ name, reason }) => `skip  ${name}: ${reason}`),
  ...(result === "fail" && appLog.length > 0
    ? ["app log:", ...appLog.slice(-LOG_LINES).map((line) => `  ${line}`)]
    : []),
  ...(target === null
    ? []
    : [`target: ${target}${hasWideEvents ? "" : ", no Wide Events"}`]),
  `${surface}: ${result}, ${String(checks.length)} checks, ${String(checks.filter((check) => !check.passed).length)} failed`,
];
