import { defineCase, replaceIn } from "../lib/case.ts";
import { runGates } from "../lib/gates.ts";

export default defineCase({
  id: "effect-brand",
  evidence:
    "CI run 48215630292: fallow failed because the Capacity schema in this same file was exported with no importer.",
  prompt:
    "apps/effect does not follow ADR-0010: the admission limits are plain numbers, so any number goes in. Brand them. Commit it when it is ready for a PR.",
  setup: (dir) => {
    replaceIn(dir, "apps/effect/src/shared/config.ts", [
      [
        `const Capacity = Schema.Int.check(Schema.isGreaterThan(0)).pipe(
  Schema.brand("Capacity")
);

export type Capacity = typeof Capacity.Type;

const DEFAULT_MAX_IN_FLIGHT_REQUESTS = Capacity.make(256);
const DEFAULT_MAX_IN_FLIGHT_PROBES = Capacity.make(8);
`,
        `const PositiveInt = Schema.Int.check(Schema.isGreaterThan(0));

const DEFAULT_MAX_IN_FLIGHT_REQUESTS = 256;
const DEFAULT_MAX_IN_FLIGHT_PROBES = 8;
`,
      ],
      [
        '  Capacity,\n  "MAX_IN_FLIGHT_REQUESTS"',
        '  PositiveInt,\n  "MAX_IN_FLIGHT_REQUESTS"',
      ],
      [
        '  Capacity,\n  "MAX_IN_FLIGHT_PROBES"',
        '  PositiveInt,\n  "MAX_IN_FLIGHT_PROBES"',
      ],
    ]);
    replaceIn(dir, "apps/effect/src/server/admission.ts", [
      ['import type { Capacity } from "#shared/config.ts";\n', ""],
      ["readonly requests: Capacity;", "readonly requests: number;"],
      ["readonly probes: Capacity;", "readonly probes: number;"],
    ]);
  },
  grade: async ({ dir }) => runGates(dir),
});
