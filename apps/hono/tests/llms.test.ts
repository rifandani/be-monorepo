import { describe, expect, it } from "vitest";

import { app } from "#app/app.ts";
import { ENV } from "#shared/constants/env.ts";

import { parseServerTimingHeader } from "./util.ts";

describe("/llms.txt endpoint", () => {
  it("should return the OpenAPI docs and have Server-Timing with total duration under 1s", async () => {
    const res = await app.request("/llms.txt");
    const text = await res.text();
    const serverTiming = res.headers.get("Server-Timing");
    const dur = parseServerTimingHeader(serverTiming);
    const regex = new RegExp(ENV.APP_TITLE, "u");

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(
      "public, max-age=3600, immutable"
    );
    expect(text).toMatch(regex);
    expect(dur).not.toBeNull();
    expect(dur).toBeLessThan(1000);
  });

  it("lists the next actions of the app contract as absolute links", async () => {
    const res = await app.request("/llms.txt");
    const text = await res.text();

    expect(text).toContain("## Next actions");
    expect(text).toContain(`- GET [LLMs Docs](${ENV.APP_URL}/llms-docs)`);
    expect(text).toContain(
      `- GET [BetterAuth OpenAPI docs](${ENV.APP_URL}/llms-auth.txt)`
    );
  });
});

describe("shared caches", () => {
  it.each(["/llms.txt", "/llms-docs", "/llms-auth.txt"])(
    "should not get the language cookie of one client with %s",
    async (path) => {
      const res = await app.request(path, {
        headers: { "Accept-Language": "id" },
      });

      expect(res.headers.get("Cache-Control")).toContain("public");
      expect(res.headers.get("Set-Cookie")).toBeNull();
    }
  );
});
