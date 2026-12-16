import { describe, expect, it } from "vitest";

import { giveAnswer, isCursorToolEvent } from "./hook-event.ts";

describe(isCursorToolEvent, () => {
  it.each([
    { event: "preToolUse", isCursor: true },
    { event: "postToolUse", isCursor: true },
    { event: "PreToolUse", isCursor: false },
    { event: "PostToolUse", isCursor: false },
  ])("should say $isCursor for the event $event", ({ event, isCursor }) => {
    const result = isCursorToolEvent(
      JSON.stringify({ hook_event_name: event })
    );

    expect(result).toBe(isCursor);
  });

  it("should say false for an unreadable payload", () => {
    const results = ["", "not json", "{}"].map(isCursorToolEvent);

    expect(results).toStrictEqual([false, false, false]);
  });
});

describe(giveAnswer, () => {
  it("should write both texts and set the exit code", () => {
    const written: string[] = [];

    const output = {
      exitCode: 0,
      stderr: {
        write: (text: string) => {
          written.push(`stderr ${text}`);
        },
      },
      stdout: {
        write: (text: string) => {
          written.push(`stdout ${text}`);
        },
      },
    };

    giveAnswer({ exitCode: 2, stderr: "refused", stdout: "deny" }, output);

    expect(written).toStrictEqual(["stdout deny", "stderr refused"]);
    expect(output.exitCode).toBe(2);
  });
});
