import { inArray, lt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { log } from "evlog";
import { Pool } from "pg";

import { shutdownObservability } from "#server/instrumentation.ts";
import { reportDefect } from "#server/observability/defect.ts";
import type { DeleteBatch } from "#server/retention.ts";
import { purgeExpired } from "#server/retention.ts";
import { ENV } from "#shared/constants/env.ts";
import { messageOf } from "#shared/utils/message-of.ts";

const PURGE_CONNECT_TIMEOUT_MS = 10_000;
const PURGE_STATEMENT_TIMEOUT_MS = 30_000;

const main = async () => {
  const connectionString = ENV.DATABASE_URL;

  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: PURGE_CONNECT_TIMEOUT_MS,
    max: 1,
    statement_timeout: PURGE_STATEMENT_TIMEOUT_MS,
  });

  const db = drizzle({ casing: "snake_case", client: pool });

  const deleteBatch: DeleteBatch = async (expiry, cutoff, limit) => {
    const expired = db
      .select({ key: expiry.key })
      .from(expiry.table)
      .where(lt(expiry.column, cutoff))
      .limit(limit);

    const result = await db
      .delete(expiry.table)
      .where(inArray(expiry.key, expired));

    return result.rowCount ?? 0;
  };

  try {
    const results = await purgeExpired({ deleteBatch, now: new Date() });

    for (const result of results) {
      log.info("db-purge", JSON.stringify(result));
    }
  } finally {
    await pool.end();
  }
};

let exitCode = 0;

try {
  await main();
} catch (error: unknown) {
  reportDefect("db-purge", error);
  exitCode = 1;
}

try {
  await shutdownObservability();
} catch (error: unknown) {
  log.error("db-purge", messageOf(error));
}

process.exit(exitCode);
