import { RuleTester } from "oxlint/plugins-dev";

import {
  noManualEffectRuntimeInTests as rule,
  noUnrunEffectInTest,
  supplyServicesThroughLayers,
} from "./effect-tests.ts";

const tester = new RuleTester({
  languageOptions: { parserOptions: { lang: "ts" } },
});

const inTest = (code: string) => ({ code, filename: "src/user.test.ts" });

const reported = (code: string) => ({
  ...inTest(code),
  errors: [{ messageId: "manualRunner" }],
});

const effectModule = 'import { Effect } from "effect";';
const runtimeModule = 'import { ManagedRuntime } from "effect";';
const manualRun = `${effectModule} Effect.runSync(program);`;

tester.run("no-manual-effect-runtime-in-tests", rule, {
  valid: [
    inTest(
      `${effectModule} it.effect("should read", () => Effect.succeed(1));`
    ),
    inTest(
      `${effectModule} const program = Effect.map(Effect.succeed(1), String);`
    ),
    inTest(`${effectModule} const { succeed } = Effect; succeed(1);`),
    inTest("runtime.runSync(program);"),
    inTest("const Effect = { runSync: (f) => f() }; Effect.runSync(program);"),
    inTest(
      `${effectModule} const run = (Effect) => Effect.runSync(program); run(fake);`
    ),
    inTest('import { Effect } from "./fake.ts"; Effect.runSync(program);'),
    inTest(
      'import { runSync } from "effect/Effect"; const options = { runSync: 1 }; options.runSync;'
    ),
    { code: manualRun, filename: "src/main.ts" },
    {
      code: `${effectModule} Effect.runPromise(program);`,
      filename: "src/user.ts",
    },
  ],
  invalid: [
    reported(manualRun),
    reported(`${effectModule} await Effect.runPromise(program);`),
    reported(`${effectModule} Effect.runFork(program);`),
    reported(`${effectModule} Effect.runPromiseExit(program);`),
    reported(`${runtimeModule} ManagedRuntime.make(layer);`),
    reported(`${effectModule} program.pipe(Effect.runSync);`),
    reported(
      'import { Effect, pipe } from "effect"; pipe(program, Effect.runSync);'
    ),
    reported(`${effectModule} const run = Effect.runSync;`),
    reported(`${effectModule} Effect["runSync"](program);`),
    reported('import { Effect as Fx } from "effect"; Fx.runSync(program);'),
    reported('import * as Eff from "effect/Effect"; Eff.runSync(program);'),
    reported('import { runSync } from "effect/Effect"; runSync(program);'),
    reported(
      'import { runPromise as go } from "effect/Effect"; await go(program);'
    ),
    reported(`${effectModule} const { runSync } = Effect; runSync(program);`),
    reported(
      `${effectModule} const { runSync: go, succeed } = Effect; go(succeed(1));`
    ),
    reported(`${runtimeModule} const { make } = ManagedRuntime; make(layer);`),
    reported('import * as E from "effect"; E.Effect.runSync(program);'),
    {
      code: manualRun,
      filename: "src/user.spec.tsx",
      errors: [{ messageId: "manualRunner" }],
    },
    {
      code: manualRun,
      filename: "apps/effect/tests/helper.ts",
      errors: [{ messageId: "manualRunner" }],
    },
  ],
});

const vitest = 'import { it, vi } from "@effect/vitest";';
const effect = 'import { Context, Effect, Layer } from "effect";';
const msw = 'import { http, HttpResponse } from "msw";';

const supplied = (code: string, messageId: string) => ({
  code,
  filename: "apps/effect/tests/user.test.ts",
  errors: [{ messageId }],
});

const supplyValid = (code: string) => ({
  code,
  filename: "apps/effect/tests/user.test.ts",
});

tester.run("supply-services-through-layers", supplyServicesThroughLayers, {
  valid: [
    supplyValid(
      `${vitest} ${effect} const users = Layer.succeed(Users)(Users.of({ find: () => Effect.succeed(user) }));`
    ),
    supplyValid(
      `${vitest} ${effect} Effect.provideService(read, RequestId, "abc");`
    ),
    supplyValid(
      `${vitest} const log = vi.spyOn(console, "log"); run(); expect(log).toHaveBeenCalled();`
    ),
    supplyValid(
      `${vitest} const onSave = vi.fn(); save(onSave); expect(onSave).toHaveBeenCalledOnce();`
    ),
    supplyValid(
      `${vitest} ${msw} server.use(http.get("https://api.test/users", vi.fn(() => HttpResponse.json([]))));`
    ),
    supplyValid(
      `${vitest} ${msw} const resolver = vi.fn(() => HttpResponse.json([])); server.use(http.post("https://api.test/users", resolver));`
    ),
    supplyValid(
      `${vitest} ${effect} ${msw} Layer.succeed(Users)(Users.of({ handlers: [http.get("https://api.test/users", vi.fn())] }));`
    ),
    supplyValid(
      `${effect} const vi = { fn: (f) => f, mock: () => 1 }; vi.mock("#app/db.ts"); Layer.succeed(Users)({ find: vi.fn(() => 1) });`
    ),
    supplyValid(
      `${vitest} import { Effect } from "effect"; Effect.map(program, vi.fn());`
    ),
    supplyValid(
      `${vitest} import { Layer } from "effect-extra"; Layer.succeed(Users)({ find: vi.fn() });`
    ),
    supplyValid(
      `${vitest} ${effect} const onSave = vi.fn(); const users = Layer.succeed(Users)(memoryUsers); save(onSave);`
    ),
    supplyValid(
      `${vitest} ${effect} const onSave = vi.fn(); Effect.provideService(Effect.sync(() => onSave()), Users, memoryUsers);`
    ),
    supplyValid(
      `${vitest} ${effect} const find = vi.fn(); const make = (find) => Layer.succeed(Users)({ find }); save(find);`
    ),
    supplyValid(
      `${vitest} ${effect} ${msw} const resolver = vi.fn(); Layer.succeed(Api)({ handlers: [http.get("https://api.test/users", resolver)] });`
    ),
    supplyValid(
      `${effect} const vi = { fn: () => 1 }; const find = vi.fn(); Layer.succeed(Users)({ find });`
    ),
    supplyValid(
      `${vitest} ${effect} const calls = { onSave: vi.fn() }; save(calls.onSave); Layer.succeed(Users)(memoryUsers);`
    ),
    supplyValid(
      `${vitest} ${effect} Effect.provideService(Effect.sync(vi.fn()), Users, memoryUsers);`
    ),
    supplyValid(
      `import { vi } from "./clock.ts"; vi.mock("#app/db.ts"); vi.spyOn(Users, "find");`
    ),
    {
      code: `${vitest} vi.mock("#features/users/repository.ts");`,
      filename: "apps/effect/src/features/users/service.ts",
    },
  ],
  invalid: [
    supplied(
      `${vitest} vi.mock("#features/users/repository.ts");`,
      "moduleMock"
    ),
    supplied(
      `${vitest} vi.mock("#features/users/repository.ts", () => ({ find: () => user }));`,
      "moduleMock"
    ),
    supplied(
      `${vitest} vi.doMock("#features/users/repository.ts");`,
      "moduleMock"
    ),
    supplied(
      `import { vi } from "vitest"; vi.mock("#features/users/repository.ts");`,
      "moduleMock"
    ),
    supplied(
      `import * as V from "@effect/vitest"; V.vi.mock("#app/db.ts");`,
      "moduleMock"
    ),
    supplied(`${vitest} vi.spyOn(users, "find");`, "spy"),
    supplied(
      `${vitest} vi.spyOn(Users.prototype, "find").mockReturnValue(user);`,
      "spy"
    ),
    supplied(`${vitest} vi.spyOn(globalThis, "fetch");`, "spy"),
    supplied(
      `${vitest} ${effect} Layer.succeed(Users)({ find: vi.fn() });`,
      "serviceFn"
    ),
    supplied(
      `${vitest} ${effect} Layer.succeed(Users)(Users.of({ find: vi.fn(() => Effect.succeed(user)) }));`,
      "serviceFn"
    ),
    supplied(`${vitest} ${effect} Users.of({ find: vi.fn() });`, "serviceFn"),
    supplied(
      `${vitest} import { Users } from "#features/users/service.ts"; Users.of({ find: vi.fn() });`,
      "serviceFn"
    ),
    supplied(
      `${vitest} ${effect} Effect.provideService(program, Users, { find: vi.fn() });`,
      "serviceFn"
    ),
    supplied(
      `${vitest} ${effect} Context.make(Users, { find: vi.fn() });`,
      "serviceFn"
    ),
    supplied(
      `${vitest} import * as Layer from "effect/Layer"; Layer.sync(Users, () => ({ find: vi.fn() }));`,
      "serviceFn"
    ),
    supplied(
      `${vitest} ${effect} const find = vi.fn(); Layer.succeed(Users)({ find: find });`,
      "serviceFn"
    ),
    supplied(
      `${vitest} ${effect} const find = vi.fn(); Layer.succeed(Users)({ find });`,
      "serviceFn"
    ),
    supplied(
      `${vitest} ${effect} const users = { find: vi.fn() }; Layer.succeed(Users)(users);`,
      "serviceFn"
    ),
    supplied(
      `${vitest} ${effect} const find = vi.fn(); const users = { find }; Effect.provideService(program, Users, users);`,
      "serviceFn"
    ),
    supplied(
      `${vitest} ${effect} const find = vi.fn(); Users.of({ find });`,
      "serviceFn"
    ),
    supplied(
      `${vitest} ${effect} const find = vi.fn(); Context.make(Users, { find });`,
      "serviceFn"
    ),
    supplied(
      `${vitest} ${effect} const find = vi.fn(); const users = Layer.succeed(Users)({ find }); expect(find).toHaveBeenCalled();`,
      "serviceFn"
    ),
    {
      code: `${vitest} vi.mock("#app/db.ts");`,
      filename: "apps/effect/src/features/users/service.test.ts",
      errors: [{ messageId: "moduleMock" }],
    },
  ],
});

const testImports = `import { it, layer, test } from "@effect/vitest"; ${effectModule}`;

const unrun = (code: string) => ({
  ...inTest(code),
  errors: [{ messageId: "unrunEffect" }],
});

tester.run("no-unrun-effect-in-test", noUnrunEffectInTest, {
  valid: [
    inTest(
      `${testImports} it.effect("reads", () => Effect.sync(() => expect(1).toBe(1)));`
    ),
    inTest(
      `${testImports} it.live("reads", () => Effect.gen(function* () { yield* read; }));`
    ),
    inTest(`${testImports} it.effect.skip("reads", () => Effect.succeed(1));`),
    inTest(
      `${testImports} it.effect.each([1])("reads", (n) => Effect.succeed(n));`
    ),
    inTest(
      `${testImports} layer(Users)("users", (it) => { it.effect("reads", () => Effect.succeed(1)); });`
    ),
    inTest(`${testImports} it("adds", () => { expect(1 + 1).toBe(2); });`),
    inTest(
      `${testImports} it("builds", () => { const program = Effect.succeed(1); expect(program).toBeDefined(); });`
    ),
    inTest(`${testImports} it("runs", () => Effect.runPromise(program));`),
    inTest(
      `${testImports} it("runs", () => Effect.succeed(1).pipe(Effect.runPromise));`
    ),
    inTest(
      `${testImports} it("runs", () => Effect.succeed(1).pipe(Effect.runPromiseWith(services)));`
    ),
    inTest(
      `${testImports} const Effect2 = { sync: (f) => f() }; it("reads", () => Effect2.sync(read));`
    ),
    inTest(
      `import { it } from "./runner.ts"; ${effectModule} it("reads", () => Effect.succeed(1));`
    ),
    inTest(
      `${testImports} it("runs", () => Effect.succeed(1).pipe(runtime.runPromise));`
    ),
    inTest(
      `${testImports} it("runs", () => Effect.succeed(1).pipe((e) => runtime.runPromise(e)));`
    ),
    inTest(
      `${testImports} const go = Effect.runPromise; it("runs", () => Effect.succeed(1).pipe(go));`
    ),
    inTest(
      `${testImports} it("builds", () => { const make = () => { return Effect.succeed(1); }; expect(make).toBeDefined(); });`
    ),
    inTest(`${testImports} const a = b; const b = a; it("loops", () => a);`),
    inTest(
      `${testImports} import { makeProgram } from "./program.ts"; it("is a known limit: the rule reads syntax, not types", () => makeProgram());`
    ),
  ],
  invalid: [
    unrun(
      `${testImports} it("reads", () => Effect.sync(() => expect(1).toBe(2)));`
    ),
    unrun(
      `${testImports} it("reads", () => Effect.gen(function* () { expect(yield* read).toBe(2); }));`
    ),
    unrun(`${testImports} it("reads", () => { return Effect.succeed(1); });`),
    unrun(
      `${testImports} it("reads", () => { const program = Effect.succeed(1); return program; });`
    ),
    unrun(
      `${testImports} const program = Effect.succeed(1); it("reads", () => program);`
    ),
    unrun(
      `${testImports} const program = Effect.succeed(1); it("reads", () => program.pipe(Effect.map(String)));`
    ),
    unrun(
      `${testImports} it("reads", () => Effect.succeed(1).pipe(Effect.map(String)));`
    ),
    unrun(
      `import { it } from "vitest"; import { Effect, pipe } from "effect"; it("reads", () => pipe(Effect.succeed(1), Effect.map(String)));`
    ),
    unrun(
      `${testImports} it("reads", () => { if (ready) { return Effect.succeed(1); } });`
    ),
    unrun(
      `${testImports} it("reads", () => { try { return Effect.succeed(1); } finally { close(); } });`
    ),
    unrun(`${testImports} test("reads", async () => Effect.succeed(1));`),
    unrun(
      `${testImports} it("reads", function () { return Effect.succeed(1); });`
    ),
    unrun(
      `${testImports} it("reads", { timeout: 100 }, () => Effect.succeed(1));`
    ),
    unrun(`${testImports} it.each([1])("reads %s", (n) => Effect.succeed(n));`),
    unrun(`${testImports} it.only("reads", () => Effect.succeed(1));`),
    unrun(
      `import { it } from "vitest"; import * as Eff from "effect/Effect"; it("reads", () => Eff.succeed(1));`
    ),
    unrun(
      `${testImports} layer(Users)("users", (it) => { it("reads", () => Effect.succeed(1)); });`
    ),
    unrun(
      `${testImports} it.layer(Users)("users", (it) => { it("reads", () => Effect.succeed(1)); });`
    ),
    {
      code: `${testImports} it("reads", () => Effect.succeed(1));`,
      filename: "apps/effect/tests/shared-cases.ts",
      errors: [{ messageId: "unrunEffect" }],
    },
  ],
});
