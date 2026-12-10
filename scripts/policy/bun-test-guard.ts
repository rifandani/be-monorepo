process.stderr.write(
  "Blocked: `bun test` starts the Bun test runner, which does not run this repo's tests. Fix: run `bun run test` (Vitest).\n"
);

process.exit(1);
