import { defineConfig } from "vitest/config";

import { maxWorkers } from "../vitest.workers.ts";

export default defineConfig({
  test: {
    environment: "node",
    include: [
      "docs/*.test.ts",
      "hooks/*.test.ts",
      "policy/*.test.ts",
      "security/*.test.ts",
      "skills/*.test.ts",
      "spec/*.test.ts",
      "vendored/*.test.ts",
      "verify/*.test.ts",
    ],
    isolate: false,
    maxWorkers,
    name: "scripts",
    pool: "threads",
    setupFiles: ["./vitest.setup.ts"],
  },
});
