import { defineConfig } from "vitest/config";

import { maxWorkers } from "../../vitest.workers.ts";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    isolate: false,
    maxWorkers,
    name: "effect",
    pool: "threads",
    setupFiles: ["./vitest.setup.ts"],
  },
});
