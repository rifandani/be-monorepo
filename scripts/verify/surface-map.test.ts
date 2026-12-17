import { describe, expect, it } from "vitest";

import { listSurfaces, mapChecks, selectSurfaces } from "./surface-map.ts";
import type { RequestCase, Surface } from "./surfaces.ts";

const get = (path: RequestCase["request"]["path"]): RequestCase => ({
  expected: { hasSpan: true, status: 200, wideEvents: 1 },
  request: { method: "GET", path },
});

const probes: Surface = {
  description: "the Probes",
  name: "probes",
  requests: () => [get("/health/live?verbose=1")],
  routes: ["GET /health/live"],
};

const widgets: Surface = {
  description: "the widgets",
  name: "widgets",
  requests: (origin) => [
    get("/widgets/42"),
    {
      ...get("/widgets"),
      request: { headers: { origin }, method: "POST", path: "/widgets" },
    },
  ],
  routes: ["GET /widgets/{id}", "POST /widgets"],
};

const cli: Surface = {
  commands: [{ args: ["health", "ready"], expected: { exitCode: 0 } }],
  description: "the CLI",
  name: "cli",
  routes: [],
};

const surfaces = [probes, widgets, cli];

const operation = { responses: { "200": { description: "OK" } } };

const document = {
  openapi: "3.1.0",
  paths: {
    "/health/live": { get: operation, summary: "Liveness probe" },
    "/widgets": { parameters: [], post: operation },
    "/widgets/{id}": { get: operation },
  },
};

const failuresOf = (map: readonly Surface[], body: typeof document | string) =>
  mapChecks(map, body).filter((check) => !check.passed);

describe(selectSurfaces, () => {
  it("should select each surface when there is no argument", () => {
    expect(selectSurfaces([], surfaces)).toStrictEqual({
      kind: "run",
      name: "all",
      surfaces,
    });
  });

  it("should select only the surface with the given name", () => {
    expect(selectSurfaces(["widgets"], surfaces)).toStrictEqual({
      kind: "run",
      name: "widgets",
      surfaces: [widgets],
    });
  });

  it("should select the list", () => {
    expect(selectSurfaces(["--list"], surfaces)).toStrictEqual({
      kind: "list",
    });
  });

  it.each([
    {
      args: ["https://effect.example"],
      title: "each surface",
      name: "all",
      selected: surfaces,
    },
    {
      args: ["https://effect.example/", "widgets"],
      title: "one surface",
      name: "widgets",
      selected: [widgets],
    },
    {
      args: ["widgets", "https://effect.example"],
      title: "one surface, with the URL last",
      name: "widgets",
      selected: [widgets],
    },
  ])("should select a target URL for $title", ({ args, name, selected }) => {
    expect(selectSurfaces(args, surfaces)).toStrictEqual({
      kind: "run",
      name,
      surfaces: selected,
      target: "https://effect.example",
    });
  });

  it.each([
    { problem: "another protocol", url: "ftp://effect.example" },
    { problem: "a path", url: "https://effect.example/api" },
    { problem: "a query", url: "https://effect.example?x=1" },
    { problem: "a user name", url: "https://maria:hunter22@effect.example" },
    { problem: "no host", url: "https://" },
  ])("should refuse a target URL with $problem", ({ url }) => {
    expect(selectSurfaces([url], surfaces)).toStrictEqual({
      kind: "refused",
      message:
        "the target URL is not correct. Give only the origin of the app, for example https://effect.example.com.",
    });
  });

  it("should select the list also with a target URL", () => {
    expect(
      selectSurfaces(["https://effect.example", "--list"], surfaces)
    ).toStrictEqual({ kind: "list" });
  });

  it("should refuse two target URLs", () => {
    expect(
      selectSurfaces(["https://a.example", "https://b.example"], surfaces)
    ).toStrictEqual({
      kind: "refused",
      message: "give only one target URL.",
    });
  });

  it("should refuse a surface that has nothing to check on a target", () => {
    expect(
      selectSurfaces(["https://effect.example", "cli"], surfaces)
    ).toStrictEqual({
      kind: "refused",
      message:
        'the surface "cli" has no read-only request, so there is nothing to check on a target URL.',
    });
  });

  it.each([
    { args: ["probe"], wrong: "probe" },
    { args: ["--lists"], wrong: "--lists" },
    { args: ["probes", "widgets"], wrong: "probes widgets" },
  ])("should refuse $wrong and give the correct names", ({ args, wrong }) => {
    expect(selectSurfaces(args, surfaces)).toStrictEqual({
      kind: "refused",
      message: `unknown surface "${wrong}". Give one of: probes, widgets, cli. Give no name to check all of them, or --list to see their routes.`,
    });
  });
});

describe(listSurfaces, () => {
  it("should give each surface and the routes that it covers", () => {
    expect(listSurfaces(surfaces)).toStrictEqual([
      "probes: the Probes",
      "  GET /health/live",
      "widgets: the widgets",
      "  GET /widgets/{id}",
      "  POST /widgets",
      "cli: the CLI",
    ]);
  });
});

describe(mapChecks, () => {
  it("should pass when each route has a surface and each surface requests its routes", () => {
    const checks = mapChecks(surfaces, document);

    expect(checks.map(({ name, passed }) => ({ name, passed }))).toStrictEqual([
      { name: "surface map: routes with no surface", passed: true },
      { name: "surface map: routes with no request", passed: true },
    ]);
  });

  it("should name a new route that no surface owns", () => {
    expect(failuresOf([widgets, cli], document)).toStrictEqual([
      {
        actual: ["GET /health/live"],
        expected: [],
        name: "surface map: routes with no surface",
        passed: false,
      },
    ]);
  });

  it("should name a route with a method that OpenAPI 3.1 has no field for", () => {
    const paths = {
      ...document.paths,
      "/widgets": {
        ...document.paths["/widgets"],
        "x-oai-additionalOperations": { QUERY: operation },
      },
    };

    const [failure] = failuresOf(surfaces, { ...document, paths });

    expect(failure?.actual).toStrictEqual(["QUERY /widgets"]);
  });

  it("should name a route that its surface owns but does not request", () => {
    const untested = { ...widgets, requests: () => [get("/widgets")] };

    expect(failuresOf([probes, untested], document)).toStrictEqual([
      {
        actual: ["GET /widgets/{id}", "POST /widgets"],
        expected: [],
        name: "surface map: routes with no request",
        passed: false,
      },
    ]);
  });

  it.each([
    { body: "Bad Gateway", problem: "is not a document" },
    { body: { ...document, paths: {} }, problem: "has no operation" },
  ])("should fail when the OpenAPI answer $problem", ({ body }) => {
    expect(
      mapChecks(surfaces, body).filter((check) => !check.passed)
    ).toStrictEqual([
      {
        actual: "no operation found",
        expected: "an OpenAPI document with operations",
        name: "surface map: OpenAPI document",
        passed: false,
      },
    ]);
  });
});
