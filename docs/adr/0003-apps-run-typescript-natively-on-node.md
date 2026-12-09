---
status: accepted
---

# Apps run TypeScript natively on Node

Both apps run their `.ts` files directly. There is no build step: `node ./src/app/node.ts` starts an app, and `tsc` only checks types (`--noEmit`). Node strips the types when it loads a file. Before, `tsc` wrote JavaScript to `dist/`, but only `node:start` used `dist/`: there was no Dockerfile and no publish step.

Type stripping only removes types. Node does not change specifiers, does not read a tsconfig, and does not generate code.

## Consequences

- **Each relative import names the real file** (`./app.ts`). A `.js` specifier for a `.ts` file fails at startup with `ERR_MODULE_NOT_FOUND`. `allowImportingTsExtensions` permits this, and TypeScript permits that option only with `noEmit`.
- **Imports across folders use `#*`** (`package.json` `imports`), not a tsconfig `paths` alias. Node reads no tsconfig, so an alias passes the type check and then fails at runtime.
- **`erasableSyntaxOnly` is on everywhere.** Without it, an `enum` passes the type check and then stops the process.
- **No `.tsx`.** Type stripping does not do JSX. A Hono JSX file is possible only as a Bun-only file.
- **`moduleResolution` is `nodenext`.** It reports a wrong extension or a missing `imports` entry during the type check, not at startup.
- **Bun stays a first-class runtime.** Each app keeps `src/app/bun.ts`. This decision removed a build step. It did not select one runtime.

## The version floor

`engines.node` is `>=26.0.0`. This is a support policy, not a requirement: type stripping is on by default since Node 22.18. `.node-version` pins the exact version that CI uses, so CI does not get new patch releases by itself, and `/bump-deps` updates the pin. Bun does not enforce `engines`, so CI enforces the floor.
