import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";

import { OtlpHeaders, toHeaderRecord } from "./otlp-headers.ts";

describe(OtlpHeaders, () => {
  it("should accept the Maple ingest key header", () => {
    assert.isTrue(isOtlpHeaders("Authorization=Bearer%20abc123"));
  });

  it("should accept an empty string as no headers", () => {
    assert.isTrue(isOtlpHeaders(""));
  });

  it("should accept a space after each comma", () => {
    assert.isTrue(isOtlpHeaders("x-a=1, x-b=2"));
  });

  it("should refuse a pair without an equals sign", () => {
    assert.isFalse(isOtlpHeaders("Authorization"));
  });

  it("should refuse a pair with an empty key", () => {
    assert.isFalse(isOtlpHeaders("=Bearer%20abc123"));
  });

  it("should refuse an empty pair between two commas", () => {
    assert.isFalse(isOtlpHeaders("x-a=1,,x-b=2"));
  });

  it.prop(
    "should never accept a value that has a pair without an equals sign",
    [HeaderRecord, HeaderName],
    ([record, bare]) => {
      const value = [encode(record), bare].filter(Boolean).join(",");

      const accepted = isOtlpHeaders(value);

      assert.isFalse(accepted);
    }
  );
});

describe(toHeaderRecord, () => {
  it("should decode the percent-encoded space of a bearer token", () => {
    const headers = OtlpHeaders.make("Authorization=Bearer%20abc123");

    const record = toHeaderRecord(headers);

    assert.deepStrictEqual(record, { Authorization: "Bearer abc123" });
  });

  it("should give no headers for an empty string", () => {
    assert.deepStrictEqual(toHeaderRecord(OtlpHeaders.make("")), {});
  });

  it("should trim the space around each key and value", () => {
    assert.deepStrictEqual(
      toHeaderRecord(OtlpHeaders.make("x-a = 1 , x-b=2")),
      {
        "x-a": "1",
        "x-b": "2",
      }
    );
  });

  it("should keep a value that is not valid percent-encoding", () => {
    assert.deepStrictEqual(toHeaderRecord(OtlpHeaders.make("x-a=100%")), {
      "x-a": "100%",
    });
  });

  it.prop(
    "should always give back the headers that were encoded",
    [HeaderRecord],
    ([record]) => {
      const headers = Schema.decodeUnknownSync(OtlpHeaders)(encode(record));

      const decoded = toHeaderRecord(headers);

      assert.deepStrictEqual(decoded, record);
    }
  );
});

const HeaderName = Schema.Literals([
  "authorization",
  "x-maple-ingest-key",
  "x-scope-orgid",
  "dd-api-key",
]);

const HeaderValue = Schema.String.check(
  Schema.makeFilter((value: string) => value.isWellFormed(), {
    expected: "a string without a lone surrogate",
  })
);

const HeaderRecord = Schema.Record(HeaderName, HeaderValue);

const isOtlpHeaders = Schema.is(OtlpHeaders);

const encode = (record: Readonly<Record<string, string>>): string =>
  Object.entries(record)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join(",");
