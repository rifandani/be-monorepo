import { Option, Predicate, Schema } from "effect";

import type { RequestCase, Surface } from "./surfaces.ts";
import { isReadOnly } from "./target-plan.ts";
import { compare } from "./verify-core.ts";
import type { Check } from "./verify-core.ts";

const LIST = "--list";
const ANY_ORIGIN = "http://localhost";

type Selection =
  | { readonly kind: "list" }
  | { readonly kind: "refused"; readonly message: string }
  | {
      readonly kind: "run";
      readonly name: string;
      readonly surfaces: readonly Surface[];
      readonly target?: string;
    };

const selectLocal = (
  args: readonly string[],
  surfaces: readonly Surface[]
): Selection => {
  const given = args.join(" ");

  if (given === "") {
    return { kind: "run", name: "all", surfaces };
  }

  if (given === LIST) {
    return { kind: "list" };
  }

  const surface = surfaces.find(({ name }) => name === given);

  return surface === undefined
    ? {
        kind: "refused",
        message: `unknown surface "${given}". Give one of: ${surfaces.map(({ name }) => name).join(", ")}. Give no name to check all of them, or ${LIST} to see their routes.`,
      }
    : { kind: "run", name: surface.name, surfaces: [surface] };
};

const originOf = (text: string): string | undefined => {
  const url = URL.parse(text);

  return url !== null &&
    ["http:", "https:"].includes(url.protocol) &&
    url.href === `${url.origin}/`
    ? url.origin
    : undefined;
};

const hasReadOnlyRequest = ({ requests }: Surface, origin: string) =>
  (requests?.(origin) ?? []).some(isReadOnly);

const selectForTarget = (
  target: string | undefined,
  names: readonly string[],
  surfaces: readonly Surface[]
): Selection => {
  if (target === undefined) {
    return {
      kind: "refused",
      message:
        "the target URL is not correct. Give only the origin of the app, for example https://effect.example.com.",
    };
  }

  const selection = selectLocal(names, surfaces);

  if (selection.kind !== "run") {
    return selection;
  }

  return selection.surfaces.some((surface) =>
    hasReadOnlyRequest(surface, target)
  )
    ? { ...selection, target }
    : {
        kind: "refused",
        message: `the surface "${selection.name}" has no read-only request, so there is nothing to check on a target URL.`,
      };
};

export const selectSurfaces = (
  args: readonly string[],
  surfaces: readonly Surface[]
): Selection => {
  const [url, ...otherUrls] = args.filter((arg) => arg.includes("://"));

  if (url === undefined) {
    return selectLocal(args, surfaces);
  }

  return otherUrls.length > 0
    ? { kind: "refused", message: "give only one target URL." }
    : selectForTarget(
        originOf(url),
        args.filter((arg) => arg !== url),
        surfaces
      );
};

export const listSurfaces = (surfaces: readonly Surface[]): readonly string[] =>
  surfaces.flatMap(({ description, name, routes }) => [
    `${name}: ${description}`,
    ...routes.map((route) => `  ${route}`),
  ]);

const decodeDocument = Schema.decodeUnknownOption(
  Schema.Struct({
    paths: Schema.Record(
      Schema.String,
      Schema.Record(Schema.String, Schema.Json)
    ),
  }),
  { errors: "all" }
);

const ADDITIONAL_OPERATIONS = "x-oai-additionalOperations";

const methodsOf = (
  fields: Readonly<Record<string, Schema.Json>>
): readonly string[] =>
  Object.entries(fields).flatMap(([field, value]) => {
    if (!Predicate.isObject(value)) {
      return [];
    }

    return field === ADDITIONAL_OPERATIONS
      ? Object.keys(value)
      : [field.toUpperCase()];
  });

const documentedRoutes = (document: Schema.Json): readonly string[] =>
  Option.match(decodeDocument(document), {
    onNone: () => [],
    onSome: ({ paths }) =>
      Object.entries(paths).flatMap(([path, fields]) =>
        methodsOf(fields).map((method) => `${method} ${path}`)
      ),
  });

const isRequestOf = (route: string, { request }: RequestCase): boolean => {
  const requested = `${request.method} ${request.path.replace(/\?.*/u, "")}`;
  const segments = requested.split("/");
  const template = route.split("/");

  return (
    template.length === segments.length &&
    template.every(
      (segment, index) => segment.startsWith("{") || segment === segments[index]
    )
  );
};

export const mapChecks = (
  surfaces: readonly Surface[],
  document: Schema.Json
): readonly Check[] => {
  const documented = documentedRoutes(document);
  const owned = new Set(surfaces.flatMap(({ routes }) => routes));

  if (documented.length === 0) {
    return [
      compare(
        "surface map: OpenAPI document",
        "an OpenAPI document with operations",
        "no operation found"
      ),
    ];
  }

  return [
    compare(
      "surface map: routes with no surface",
      [],
      documented.filter((route) => !owned.has(route))
    ),
    compare(
      "surface map: routes with no request",
      [],
      surfaces.flatMap(({ requests, routes }) => {
        const cases = requests?.(ANY_ORIGIN) ?? [];

        return routes.filter(
          (route) => !cases.some((verifyCase) => isRequestOf(route, verifyCase))
        );
      })
    ),
  ];
};
