import { defineRule } from "@oxlint/plugins";
import type { ESTree, SourceCode } from "@oxlint/plugins";

import {
  constInitializer,
  definition,
  imported,
  matchesImport,
  memberName,
} from "../syntax.ts";

const EFFECT_HTTP = ["effect/http"];
const REQUEST_SERVICE = "HttpServerRequest.HttpServerRequest";
const TRACER_PREDICATE = "HttpMiddleware.TracerDisabledWhen";

const PATH_FUNCTION = "pathOf";
const URL_PROPERTIES = new Set(["url", "originalUrl"]);
const EQUALITY = new Set(["==", "===", "!=", "!=="]);

const REWRITES = new Set([
  "toLowerCase",
  "toUpperCase",
  "replace",
  "replaceAll",
]);

const COMPARES_RECEIVER = new Set([
  "startsWith",
  "endsWith",
  "match",
  "localeCompare",
]);

const COMPARES_ARGUMENT = new Set(["has", "get", "includes", "test"]);

const isFrom = (
  source: SourceCode,
  node: ESTree.Node | undefined,
  name: string
) =>
  node !== undefined &&
  matchesImport(imported(source, node), EFFECT_HTTP, name);

const isPipedFromRequest = (
  source: SourceCode,
  call: ESTree.CallExpression
) => {
  const pipe = call.parent;

  return (
    pipe.type === "CallExpression" &&
    pipe.arguments[0] === call &&
    pipe.callee.type === "MemberExpression" &&
    memberName(pipe.callee) === "pipe" &&
    isFrom(source, pipe.callee.object, REQUEST_SERVICE)
  );
};

const receivesRequest = (source: SourceCode, callback: ESTree.Node) => {
  const call = callback.parent;

  if (call?.type !== "CallExpression") {
    return false;
  }

  if (call.callee.type === "CallExpression") {
    return isFrom(source, call.callee.arguments[0], TRACER_PREDICATE);
  }

  return (
    isFrom(source, call.arguments[0], REQUEST_SERVICE) ||
    isPipedFromRequest(source, call)
  );
};

const isRequest = (source: SourceCode, node: ESTree.Node): boolean => {
  if (node.type !== "Identifier") {
    return false;
  }

  const initializer = constInitializer(source, node);

  if (initializer !== undefined) {
    return (
      initializer.type === "YieldExpression" &&
      initializer.argument !== null &&
      isFrom(source, initializer.argument, REQUEST_SERVICE)
    );
  }

  const binding = definition(source, node);

  return (
    binding?.type === "Parameter" &&
    binding.node.type === "ArrowFunctionExpression" &&
    binding.node.params[0] === binding.name &&
    receivesRequest(source, binding.node)
  );
};

const isRewrittenUrl = (
  source: SourceCode,
  call: ESTree.CallExpression
): boolean => {
  if (call.callee.type === "Identifier") {
    const [argument] = call.arguments;

    return (
      call.callee.name === PATH_FUNCTION &&
      argument !== undefined &&
      isRequestUrl(source, argument)
    );
  }

  return (
    call.callee.type === "MemberExpression" &&
    REWRITES.has(memberName(call.callee) ?? "") &&
    isRequestUrl(source, call.callee.object)
  );
};

const isFirstPart = (source: SourceCode, node: ESTree.MemberExpression) =>
  node.property.type === "Literal" &&
  node.property.value === 0 &&
  node.object.type === "CallExpression" &&
  node.object.callee.type === "MemberExpression" &&
  memberName(node.object.callee) === "split" &&
  isRequestUrl(source, node.object.callee.object);

function isRequestUrl(source: SourceCode, node: ESTree.Node): boolean {
  if (node.type === "MemberExpression") {
    return (
      (URL_PROPERTIES.has(memberName(node) ?? "") &&
        isRequest(source, node.object)) ||
      isFirstPart(source, node)
    );
  }

  if (node.type === "CallExpression") {
    return isRewrittenUrl(source, node);
  }

  const initializer = constInitializer(source, node);

  return initializer !== undefined && isRequestUrl(source, initializer);
}

const isPathText = (node: ESTree.Node | undefined) =>
  node?.type !== "Literal" ||
  (typeof node.value === "string" && node.value.includes("/"));

const comparesInCall = (source: SourceCode, call: ESTree.CallExpression) => {
  if (call.callee.type !== "MemberExpression") {
    return false;
  }

  const method = memberName(call.callee) ?? "";
  const [argument] = call.arguments;

  if (isRequestUrl(source, call.callee.object)) {
    return (
      COMPARES_RECEIVER.has(method) ||
      (method === "includes" && isPathText(argument))
    );
  }

  return (
    COMPARES_ARGUMENT.has(method) &&
    argument !== undefined &&
    isRequestUrl(source, argument)
  );
};

export const noRequestUrlComparison = defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow a comparison of the URL of an `HttpServerRequest` with a path.",
    },
    messages: {
      requestUrlComparison:
        "This code compares the request URL with a path. The router also accepts other forms of that path (a trailing slash, upper case, a double slash, a percent escape), so this policy and the router disagree. Fix: make a matcher with `matchRoutes` from `apps/effect/src/server/route-match.ts` and call it with `request.url`.",
    },
    schema: [],
  },
  create(context) {
    const source = context.sourceCode;

    const report = (node: ESTree.Node) => {
      context.report({ messageId: "requestUrlComparison", node });
    };

    return {
      BinaryExpression(node) {
        if (
          EQUALITY.has(node.operator) &&
          (isRequestUrl(source, node.left) || isRequestUrl(source, node.right))
        ) {
          report(node);
        }
      },
      CallExpression(node) {
        if (comparesInCall(source, node)) {
          report(node);
        }
      },
      SwitchStatement(node) {
        if (isRequestUrl(source, node.discriminant)) {
          report(node.discriminant);
        }
      },
    };
  },
});
