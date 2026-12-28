import { fileURLToPath } from "node:url";

import { config } from "@dotenvx/dotenvx";
import { defineConfig } from "vitest/config";

const { parsed } = config({
  path: fileURLToPath(new URL("env.example", import.meta.url)),
  processEnv: {},
});

export default defineConfig({
  test: {
    env: parsed,
    environment: "node",
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    isolate: false,
    name: "hono",
    pool: "threads",
    setupFiles: ["./vitest.setup.ts"],
  },
});
