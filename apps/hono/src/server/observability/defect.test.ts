import { EvlogError, initLogger } from "evlog";
import type { WideEvent } from "evlog";
import * as fc from "fast-check";
import { HTTPException } from "hono/http-exception";
import { HTTPError, TimeoutError } from "ky";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ZodError } from "zod";

import {
  isExpectedFailure,
  reportDefect,
  reportProcessDefects,
} from "./defect.ts";
import type { ProcessEvents } from "./defect.ts";

const drained: WideEvent[] = [];

const listen = () => {
  const listeners = new Map<string, (cause: unknown) => void>();
  let reports = 0;

  const events: ProcessEvents = {
    on: (event, listener) => {
      listeners.set(event, listener);
    },
  };

  reportProcessDefects(events, () => {
    reports += 1;
  });

  return {
    emit: (event: string, cause: Error) => listeners.get(event)?.(cause),
    reports: () => reports,
  };
};

describe("defect reports", () => {
  beforeAll(() => {
    initLogger({
      drain: ({ event }) => {
        drained.push(event);
      },
      pretty: false,
      silent: true,
    });
  });

  beforeEach(() => {
    drained.length = 0;
  });

  describe(isExpectedFailure, () => {
    it("should call a refused request an expected failure", () => {
      expect(isExpectedFailure(new ZodError([]))).toBeTruthy();
    });

    it("should call a failed upstream call an expected failure", () => {
      const upstream = new Request("https://upstream.example/resource");

      expect(
        isExpectedFailure(
          new HTTPError(new Response(null, { status: 500 }), upstream, {
            method: "get",
          } as never)
        )
      ).toBeTruthy();
      expect(isExpectedFailure(new TimeoutError(upstream))).toBeTruthy();
    });

    it("should call an unexpected throw a defect", () => {
      expect(
        isExpectedFailure(new TypeError("undefined is not a function"))
      ).toBeFalsy();
    });

    it("should classify an HTTP exception by its status", () => {
      fc.assert(
        fc.property(fc.integer({ max: 599, min: 400 }), (status) => {
          const exception = new HTTPException(
            status as ConstructorParameters<typeof HTTPException>[0]
          );

          const isDefect = status >= 500 && ![502, 503, 504].includes(status);

          expect(isExpectedFailure(exception)).toBe(!isDefect);
        })
      );
    });
  });

  describe(reportDefect, () => {
    it("should send a defect to the drain with its name and details", () => {
      reportDefect("node-server.close", new Error("socket hang up"), {
        exitCode: 1,
      });

      expect(drained).toHaveLength(1);
      expect(drained[0]).toMatchObject({
        defect: { exitCode: 1, name: "node-server.close" },
        error: { message: "socket hang up" },
        level: "error",
      });
    });

    it("should send a thrown value that is not an Error", () => {
      reportDefect("purge", "connection lost");

      expect(drained[0]).toMatchObject({
        error: { message: "connection lost" },
      });
    });

    it("should drop an expected failure", () => {
      reportDefect("purge", new EvlogError({ message: "busy", status: 503 }));

      expect(drained).toHaveLength(0);
    });
  });

  describe(reportProcessDefects, () => {
    it.each([
      ["uncaughtException", "uncaught-exception"],
      ["unhandledRejection", "unhandled-rejection"],
    ])("should report a %s, then stop the process", (event, name) => {
      const process = listen();

      process.emit(event, new Error("nobody caught this"));

      expect(drained[0]).toMatchObject({ defect: { name } });
      expect(process.reports()).toBe(1);
    });
  });
});
