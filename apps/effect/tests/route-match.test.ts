import { assert, describe, it } from "@effect/vitest";
import { Schema } from "effect";

import { matchRoutes } from "#server/route-match.ts";

const encodeSegment = (text: string) => encodeURIComponent(text.toWellFormed());

describe(matchRoutes, () => {
  const matches = matchRoutes(["/mcp", "/health/live"]);

  it("matches each of its paths", () => {
    assert.isTrue(matches("/mcp"));
    assert.isTrue(matches("/health/live"));
  });

  it("matches the URL forms of both transports", () => {
    assert.isTrue(matches("/mcp/?source=browser"));
    assert.isTrue(matches("https://example.test/mcp"));
  });

  it("does not match other paths", () => {
    assert.isFalse(matches("/mcp-not-selected"));
    assert.isFalse(matches("/health"));
    assert.isFalse(matches("/"));
  });

  it("does not match a path with a malformed escape", () => {
    assert.isFalse(matches("/mcp%zz"));
  });

  it("matches nothing when it has no path", () => {
    const matchesNothing = matchRoutes([]);

    assert.isFalse(matchesNothing("/mcp"));
  });

  it.prop(
    "should never match a path below or above one of its paths",
    [Schema.NonEmptyString],
    ([segment]) => {
      const encoded = encodeSegment(segment);

      const below = matches(`/mcp/${encoded}`);
      const above = matches(`/${encoded}/mcp`);

      assert.isFalse(below);
      assert.isFalse(above);
    }
  );
});
