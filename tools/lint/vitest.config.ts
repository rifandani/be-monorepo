import { defineConfig } from "vitest/config";

import { maxWorkers } from "../../vitest.workers.ts";

export default defineConfig({
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    isolate: false,
    maxWorkers,
    name: "tooling",
    pool: "threads",
    setupFiles: ["./vitest.setup.ts"],
  },
});
