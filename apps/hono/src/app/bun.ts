import { log } from "evlog";

import { shutdownObservability } from "#server/instrumentation.ts";
import { reportProcessDefects } from "#server/observability/defect.ts";
import { ENV } from "#shared/constants/env.ts";
import { messageOf } from "#shared/utils/message-of.ts";

import { app } from "./app.ts";

const exitAfterDefect = async () => {
  try {
    await shutdownObservability();
  } catch (error: unknown) {
    log.error("bun-server", messageOf(error));
  }

  process.exit(1);
};

const stopAfterDefect = () => {
  void exitAfterDefect();
};

reportProcessDefects(process, stopAfterDefect);

export default {
  fetch: app.fetch,
  port: ENV.PORT,
};
