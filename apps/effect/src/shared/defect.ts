import type { ProcessEventMap } from "node:process";

import { Cause, Effect } from "effect";

type DefectDetails = Readonly<Record<string, string | number | boolean>>;

export const reportDefect = (
  name: string,
  cause: Cause.Cause<unknown>,
  details: DefectDetails = {}
): Effect.Effect<void> =>
  Cause.hasDies(cause)
    ? Effect.logError(`Defect in ${name}`, cause).pipe(
        Effect.annotateLogs({ ...details, "defect.name": name })
      )
    : Effect.void;

const PROCESS_DEFECTS = ["uncaughtException", "unhandledRejection"] as const;

type DefectListener = (...args: ProcessEventMap["unhandledRejection"]) => void;

type ProcessDefectEvent = (typeof PROCESS_DEFECTS)[number];

type Subscribe = (event: ProcessDefectEvent, listener: DefectListener) => void;

export interface ProcessEvents {
  readonly on: Subscribe;
  readonly off: Subscribe;
}

export const processDefect = (events: ProcessEvents): Effect.Effect<never> =>
  Effect.callback<never>((resume) => {
    const onDefect: DefectListener = (defect) => {
      resume(Effect.die(defect));
    };

    for (const event of PROCESS_DEFECTS) {
      events.on(event, onDefect);
    }

    return Effect.sync(() => {
      for (const event of PROCESS_DEFECTS) {
        events.off(event, onDefect);
      }
    });
  });
