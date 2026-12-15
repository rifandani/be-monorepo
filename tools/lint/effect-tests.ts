import { definePlugin, defineRule } from "@oxlint/plugins";
import type { ESTree, SourceCode } from "@oxlint/plugins";

import {
  contains,
  returnedExpressions,
} from "./anti-slop-effect/shared/effect-modules.ts";
import {
  imported,
  inlineValue,
  isCallback,
  propertyKeyName,
  memberName,
  runner,
  vitest,
} from "./landmines/syntax.ts";

const TEST_FILE_PATTERN = /\.(?:test|spec)\.[cm]?[jt]sx?$/u;

const EFFECT_RUNTIME_METHODS = new Set([
  "runCallback",
  "runCallbackWith",
  "runFork",
  "runForkWith",
  "runPromise",
  "runPromiseExit",
  "runPromiseExitWith",
  "runPromiseWith",
  "runSync",
  "runSyncExit",
  "runSyncExitWith",
  "runSyncWith",
]);

const TEST_DIRECTORY_PATTERN = /(?:^|\/)tests\//u;

const isTestFile = (path: string) => {
  const filename = path.replaceAll("\\", "/");

  return (
    TEST_FILE_PATTERN.test(filename) || TEST_DIRECTORY_PATTERN.test(filename)
  );
};

const EFFECT_SUBPATH = "effect/";

const effectPath = (source: SourceCode, callee: ESTree.Node) => {
  const ref = imported(source, callee, false);

  const from = ref?.from ?? "";
  const names = ref?.names ?? [];

  if (from === "effect") {
    return names;
  }

  return from.startsWith(EFFECT_SUBPATH)
    ? [from.slice(EFFECT_SUBPATH.length), ...names]
    : [];
};

const isRunnerPath = ([module, method, ...rest]: readonly string[]) => {
  if (method === undefined || rest.length > 0) {
    return false;
  }

  return module === "Effect"
    ? EFFECT_RUNTIME_METHODS.has(method)
    : module === "ManagedRuntime" && method === "make";
};

const isManualRunner = (source: SourceCode, node: ESTree.Node) =>
  isRunnerPath(effectPath(source, node));

const destructuredRunners = (
  source: SourceCode,
  node: ESTree.Node
): ESTree.Node[] => {
  const { parent } = node;

  if (
    parent?.type !== "VariableDeclarator" ||
    parent.init !== node ||
    parent.id.type !== "ObjectPattern"
  ) {
    return [];
  }

  const path = effectPath(source, node);

  return parent.id.properties.filter((property) => {
    const name = propertyKeyName(property);

    return name !== undefined && isRunnerPath([...path, name]);
  });
};

const manualRunnersAt = (
  source: SourceCode,
  node: ESTree.Node
): ESTree.Node[] => {
  if (isManualRunner(source, node)) {
    return [node];
  }

  const { parent } = node;

  return parent?.type === "MemberExpression" && parent.object === node
    ? manualRunnersAt(source, parent)
    : destructuredRunners(source, node);
};

export const noManualEffectRuntimeInTests = defineRule({
  create(context) {
    if (!isTestFile(context.filename)) {
      return {};
    }

    const source = context.sourceCode;

    return {
      ImportDeclaration(node) {
        for (const variable of source.getDeclaredVariables(node)) {
          for (const { identifier } of variable.references) {
            for (const manualRunner of manualRunnersAt(source, identifier)) {
              context.report({ messageId: "manualRunner", node: manualRunner });
            }
          }
        }
      },
    };
  },
  meta: {
    docs: {
      description:
        "Disallow manually creating or running Effect runtimes in tests; use @effect/vitest.",
    },
    messages: {
      manualRunner:
        "Tests cannot run Effects by hand. Effect.run* and ManagedRuntime.make skip the test runtime's scope, clock, and layer cleanup. Fix: write the test with `it.effect(...)` or `it.layer(layer)(...)` from `@effect/vitest`.",
    },
    type: "problem",
  },
});

const MAX_BINDING_DEPTH = 4;

const pipeParts = (source: SourceCode, call: ESTree.CallExpression) => {
  const { callee } = call;

  if (callee.type === "MemberExpression" && memberName(callee) === "pipe") {
    return { operators: call.arguments, subject: callee.object };
  }

  const name = effectPath(source, callee).join(".");
  const [subject, ...operators] = call.arguments;

  return subject !== undefined && (name === "pipe" || name === "Function.pipe")
    ? { operators, subject }
    : undefined;
};

const runsEffect = (source: SourceCode, operator: ESTree.Node) =>
  contains(
    inlineValue(source, operator) ?? operator,
    (node) =>
      (node.type === "Identifier" && EFFECT_RUNTIME_METHODS.has(node.name)) ||
      isManualRunner(source, node)
  );

const isEffect = (
  source: SourceCode,
  node: ESTree.Node,
  depth: number
): boolean => {
  const value = inlineValue(source, node);

  if (value === undefined || depth > MAX_BINDING_DEPTH) {
    return false;
  }

  if (value !== node) {
    return isEffect(source, value, depth + 1);
  }

  if (node.type !== "CallExpression") {
    return false;
  }

  const piped = pipeParts(source, node);

  if (piped !== undefined) {
    return (
      isEffect(source, piped.subject, depth) &&
      !piped.operators.some((operator) => runsEffect(source, operator))
    );
  }

  const [module, method] = effectPath(source, node.callee);

  return (
    module === "Effect" &&
    method !== undefined &&
    !isManualRunner(source, node.callee)
  );
};

const PLAIN_TESTS = new Set(["it", "test"]);

const EFFECT_TESTS = new Set(["effect", "live"]);

const isPlainTest = (source: SourceCode, call: ESTree.CallExpression) => {
  const test = runner(source, call);

  return (
    test !== undefined &&
    !test.alchemy &&
    PLAIN_TESTS.has(test.name) &&
    !test.members.some((member) => EFFECT_TESTS.has(member))
  );
};

export const noUnrunEffectInTest = defineRule({
  create(context) {
    const source = context.sourceCode;

    return {
      CallExpression(node) {
        if (!isPlainTest(source, node)) {
          return;
        }

        const returned = node.arguments
          .map((argument) => inlineValue(source, argument))
          .filter(isCallback)
          .flatMap(returnedExpressions);

        for (const expression of returned) {
          if (isEffect(source, expression, 0)) {
            context.report({ messageId: "unrunEffect", node: expression });
          }
        }
      },
    };
  },
  meta: {
    docs: {
      description:
        "Disallow a plain it or test callback that returns an Effect, because Vitest does not run it.",
    },
    messages: {
      unrunEffect:
        "This test returns an Effect that never runs. Vitest does not run an Effect that a plain `it` or `test` returns, so the test passes and checks nothing. Fix: use `it.effect(...)` from `@effect/vitest`.",
    },
    type: "problem",
  },
});

const MODULE_MOCKS = new Set(["mock", "doMock"]);

const SERVICE_MODULES = new Set(["Context", "Layer"]);

const SERVICE_SUPPLIERS = new Set([
  "Effect.provideService",
  "Effect.provideServiceEffect",
]);

const NETWORK_HANDLERS = new Set(["http", "graphql", "ws"]);

const vitestMethod = (source: SourceCode, callee: ESTree.Node) => {
  const ref = imported(source, callee, false);

  const [framework, method, ...rest] =
    ref !== undefined && vitest.includes(ref.from) ? ref.names : [];

  return framework === "vi" && rest.length === 0 ? method : undefined;
};

const rootCallee = (node: ESTree.Node): ESTree.Node =>
  node.type === "CallExpression" ? rootCallee(node.callee) : node;

const providesProgram = (call: ESTree.CallExpression, child: ESTree.Node) =>
  call.arguments.length > 2 && call.arguments[0] === child;

const isOfCall = (callee: ESTree.Node) =>
  callee.type === "MemberExpression" &&
  !callee.computed &&
  callee.property.type === "Identifier" &&
  callee.property.name === "of";

const suppliesService = (
  source: SourceCode,
  call: ESTree.CallExpression,
  child: ESTree.Node
) => {
  const callee = rootCallee(call.callee);

  if (isOfCall(callee)) {
    return true;
  }

  const [module, method, ...rest] = effectPath(source, callee);

  if (module === undefined || method === undefined || rest.length > 0) {
    return false;
  }

  if (module === "Effect") {
    return (
      SERVICE_SUPPLIERS.has(`${module}.${method}`) &&
      !providesProgram(call, child)
    );
  }

  return SERVICE_MODULES.has(module);
};

const handlesNetwork = (source: SourceCode, call: ESTree.CallExpression) => {
  const ref = imported(source, call.callee, false);

  return (
    ref !== undefined &&
    ref.from === "msw" &&
    NETWORK_HANDLERS.has(ref.names[0] ?? "")
  );
};

const replacesService = (source: SourceCode, node: ESTree.Node) => {
  let child: ESTree.Node = node;

  for (
    let current = node.parent;
    current !== null && current !== undefined;
    current = current.parent
  ) {
    if (current.type === "CallExpression") {
      if (handlesNetwork(source, current)) {
        return false;
      }

      if (suppliesService(source, current, child)) {
        return true;
      }
    }

    child = current;
  }

  return false;
};

const VALUE_WRAPPERS = new Set([
  "ArrayExpression",
  "ObjectExpression",
  "Property",
  "TSAsExpression",
  "TSNonNullExpression",
  "TSSatisfiesExpression",
]);

const declaratorOf = (node: ESTree.Node): ESTree.VariableDeclarator | null => {
  let child: ESTree.Node = node;
  let current = node.parent;

  while (
    current !== null &&
    current !== undefined &&
    VALUE_WRAPPERS.has(current.type) &&
    (current.type !== "Property" || current.value === child)
  ) {
    child = current;
    current = current.parent;
  }

  return current?.type === "VariableDeclarator" && current.init === child
    ? current
    : null;
};

const boundIntoService = (
  source: SourceCode,
  node: ESTree.Node,
  depth: number
): boolean => {
  const declarator = declaratorOf(node);

  if (declarator === null || depth > MAX_BINDING_DEPTH) {
    return false;
  }

  return source
    .getDeclaredVariables(declarator)
    .some((variable) =>
      variable.references.some(
        ({ identifier }) =>
          identifier !== declarator.id &&
          (replacesService(source, identifier) ||
            boundIntoService(source, identifier, depth + 1))
      )
    );
};

const spiesOnConsole = (node: ESTree.CallExpression) => {
  const [target] = node.arguments;

  return target?.type === "Identifier" && target.name === "console";
};

export const supplyServicesThroughLayers = defineRule({
  create(context) {
    if (!isTestFile(context.filename)) {
      return {};
    }

    const source = context.sourceCode;

    return {
      CallExpression(node) {
        const method = vitestMethod(source, node.callee);

        if (method !== undefined && MODULE_MOCKS.has(method)) {
          context.report({ messageId: "moduleMock", node: node.callee });
        } else if (method === "spyOn" && !spiesOnConsole(node)) {
          context.report({ messageId: "spy", node: node.callee });
        } else if (
          method === "fn" &&
          (replacesService(source, node) || boundIntoService(source, node, 0))
        ) {
          context.report({ messageId: "serviceFn", node: node.callee });
        }
      },
    };
  },
  meta: {
    docs: {
      description:
        "Require Effect tests to supply services through test Layers instead of module mocks, spies, and vi.fn stand-ins; MSW at the network boundary stays allowed.",
    },
    messages: {
      moduleMock:
        "Effect tests cannot replace modules. vi.mock and vi.doMock fake at the module boundary, so the real service wiring never runs and the test keeps passing when it breaks. Fix: provide a test implementation with `Layer.succeed(Service)(...)` or `it.layer(layer)(...)`, or fake HTTP at the network boundary with MSW (ADR-0001).",
      serviceFn:
        "Effect tests cannot build services out of vi.fn. A vi.fn stand-in records calls instead of behaving like the service, so the test cannot detect breakage. Fix: give the test Layer a small real implementation (an in-memory adapter) and assert on observable results.",
      spy: "Effect tests cannot spy on collaborators. vi.spyOn replaces a dependency in place instead of supplying it through the environment. Fix: provide a test Layer for the service, or fake HTTP at the network boundary with MSW (ADR-0001); `vi.spyOn(console, ...)` stays allowed.",
    },
    type: "problem",
  },
});

export default definePlugin({
  meta: { name: "effect-tests" },
  rules: {
    "no-manual-effect-runtime-in-tests": noManualEffectRuntimeInTests,
    "no-unrun-effect-in-test": noUnrunEffectInTest,
    "supply-services-through-layers": supplyServicesThroughLayers,
  },
});
