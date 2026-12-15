import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";

import { matchStaticRoute } from "#server/route-match.ts";

describe(matchStaticRoute, () => {
  const matches = matchStaticRoute("/mcp");

  it("matches the MCP POST and OPTIONS routes in both URL forms", () => {
    assert.isTrue(matches("POST", "/mcp"));
    assert.isTrue(matches("OPTIONS", "/mcp/?source=browser"));
    assert.isTrue(matches("OPTIONS", "https://example.test/mcp"));
  });

  it("does not match other methods or paths", () => {
    assert.isFalse(matches("DELETE", "/mcp"));
    assert.isFalse(matches("GET", "/mcp"));
    assert.isFalse(matches("POST", "/mcp-not-selected"));
    assert.isFalse(matches("OPTIONS", "/mcp/other"));
  });

  it.prop(
    "should never match a method other than POST or OPTIONS",
    [Schema.Literals(OTHER_METHODS), Schema.String],
    ([method, query]) => {
      const url = `/mcp?${encodeSegment(query)}`;

      const result = matches(method, url);

      assert.isFalse(result);
    }
  );

  it.prop(
    "should never match a path below or above the MCP path",
    [Schema.Literals(["POST", "OPTIONS"]), Schema.NonEmptyString],
    ([method, segment]) => {
      const encoded = encodeSegment(segment);

      const below = matches(method, `/mcp/${encoded}`);
      const above = matches(method, `/${encoded}/mcp`);

      assert.isFalse(below);
      assert.isFalse(above);
    }
  );
});

const encodeSegment = (text: string) => encodeURIComponent(text.toWellFormed());

const OTHER_METHODS = [
  "GET",
  "HEAD",
  "PUT",
  "PATCH",
  "DELETE",
  "CONNECT",
  "TRACE",
  "post",
  "options",
] as const;
