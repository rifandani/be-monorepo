import { PROBES } from "#features/health/api.ts";
import { makeProbePolicy } from "#server/probes.ts";
import { makeWideEvents } from "#server/wide-events.ts";

export const {
  matchesProbe,
  matchesUntracedProbe,
  quietProbes,
  tracerDisabledForProbes,
} = makeProbePolicy(Object.values(PROBES));

export const wideEvents = makeWideEvents(matchesProbe);
