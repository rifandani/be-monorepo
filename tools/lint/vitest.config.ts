import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    isolate: false,
    name: "tooling",
    pool: "threads",
    setupFiles: ["./vitest.setup.ts"],
  },
});
