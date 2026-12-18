import { defineConfig } from "vitest/config";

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
    name: "scripts",
    setupFiles: ["./vitest.setup.ts"],
  },
});
