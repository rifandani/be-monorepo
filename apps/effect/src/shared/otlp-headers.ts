import { Schema } from "effect";

const pairPattern = /^[^=,\s][^=,]*=[^,]*$/u;

const isOtlpHeaders = (value: string): boolean =>
  value === "" ||
  value.split(",").every((pair) => pairPattern.test(pair.trim()));

export const OtlpHeaders = Schema.String.check(
  Schema.makeFilter(isOtlpHeaders, {
    expected: 'comma-separated "key=value" pairs, or an empty string',
  })
).pipe(Schema.brand("OtlpHeaders"));

type OtlpHeaders = typeof OtlpHeaders.Type;

const decodeValue = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

export const toHeaderRecord = (
  headers: OtlpHeaders
): Record<string, string> => {
  if (headers === "") {
    return {};
  }

  return Object.fromEntries(
    headers.split(",").map((pair) => {
      const separator = pair.indexOf("=");

      return [
        pair.slice(0, separator).trim(),
        decodeValue(pair.slice(separator + 1).trim()),
      ];
    })
  );
};
