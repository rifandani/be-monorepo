import { definePlugin } from "@oxlint/plugins";

import { decodeAllErrors } from "./rules/decode-all-errors.ts";
import { noAmbientEnv } from "./rules/no-ambient-env.ts";
import { noRequestUrlComparison } from "./rules/no-request-url-comparison.ts";
import { requireQueryLimit } from "./rules/require-query-limit.ts";
import { validatedHttpResponse } from "./rules/validated-http-response.ts";

export default definePlugin({
  meta: { name: "io-boundary" },
  rules: {
    "decode-all-errors": decodeAllErrors,
    "no-ambient-env": noAmbientEnv,
    "no-request-url-comparison": noRequestUrlComparison,
    "require-query-limit": requireQueryLimit,
    "validated-http-response": validatedHttpResponse,
  },
});
