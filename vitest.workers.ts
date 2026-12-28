import { availableParallelism } from "node:os";

const WORKER_LIMIT = 4;

export const maxWorkers = Math.max(
  1,
  Math.min(WORKER_LIMIT, availableParallelism() - 1)
);
