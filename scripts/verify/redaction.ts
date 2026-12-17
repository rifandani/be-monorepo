import { Predicate } from "effect";
import type { Schema } from "effect";

type Headers = Readonly<Record<string, string>>;

const REDACTED = "[redacted]";
const SHORTEST_UNIQUE_SECRET = 8;

const SECRET_NAME =
  /^(?!access-control-).*(?:authorization|cookie|credential|password|secret|session|signature|token|api-?key)/iu;

const PUBLIC_PAIRS = new Set([
  "domain",
  "expires",
  "httponly",
  "language",
  "max-age",
  "partitioned",
  "path",
  "priority",
  "samesite",
  "secure",
]);

export const isSecretName = (name: string): boolean => SECRET_NAME.test(name);

const pairValues = (value: string): readonly string[] =>
  value.split(/[;,]\s*/u).flatMap((pair) => {
    const separator = pair.indexOf("=");
    const name = pair.slice(0, Math.max(separator, 0)) || pair;

    return PUBLIC_PAIRS.has(name.trim().toLowerCase())
      ? []
      : [pair.slice(separator + 1).trim()];
  });

const secretParts = (value: string): readonly string[] => [
  value,
  ...[value.replace(/^\S+\s+/u, ""), ...pairValues(value)]
    .flatMap((part) => [part, part.replaceAll(/^"|"$/gu, "")])
    .filter((part) => !/^=*$/u.test(part)),
];

const patternOf = (secret: string): string => {
  const text = RegExp.escape(secret);

  if (secret.length >= SHORTEST_UNIQUE_SECRET) {
    return text;
  }

  const start = /^[\p{L}\p{N}]/u.test(secret)
    ? String.raw`(?<![\p{L}\p{N}])`
    : "";

  const end = /[\p{L}\p{N}]$/u.test(secret) ? String.raw`(?![\p{L}\p{N}])` : "";

  return `${start}${text}${end}`;
};

const secretsOf = (messages: readonly Headers[]): readonly string[] => {
  const secrets = messages
    .flatMap((headers) => Object.entries(headers))
    .flatMap(([name, value]) =>
      isSecretName(name) && value !== "" ? secretParts(value) : []
    );

  return [...new Set(secrets)].toSorted(
    (left, right) => right.length - left.length
  );
};

const isJsonArray = (value: Schema.Json): value is Schema.JsonArray =>
  Array.isArray(value);

const isJsonObject = (value: Schema.Json): value is Schema.JsonObject =>
  Predicate.isObject(value);

export const redactSecret = (value: Schema.Json): Schema.Json =>
  value === null || Predicate.isBoolean(value) ? value : REDACTED;

export const redactorFor = (messages: readonly Headers[]) => {
  const secrets = secretsOf(messages);
  const pattern = new RegExp(secrets.map(patternOf).join("|"), "gu");

  const text = (value: string) =>
    secrets.length === 0 ? value : value.replaceAll(pattern, REDACTED);

  const json = (value: Schema.Json): Schema.Json => {
    if (Predicate.isString(value)) {
      return text(value);
    }

    if (Predicate.isNumber(value)) {
      return secrets.includes(String(value)) ? REDACTED : value;
    }

    if (isJsonArray(value)) {
      return value.map(json);
    }

    return isJsonObject(value) ? object(value) : value;
  };

  const object = (value: Schema.JsonObject): Schema.JsonObject =>
    Object.fromEntries(
      Object.entries(value).map(([name, field]) => [
        text(name),
        isSecretName(name) ? redactSecret(field) : json(field),
      ])
    );

  const headers = (values: Headers): Headers =>
    Object.fromEntries(
      Object.entries(values).map(([name, value]) => [
        name,
        isSecretName(name) ? REDACTED : text(value),
      ])
    );

  return { headers, json, object, text };
};
