# @workspace/typescript-config

## 1.3.0

No changes in this release.

## 1.2.0

### Minor Changes

- Add one capability contract and a resilience policy, with lint rules that enforce them. Adopt rat-stack lint rules, lint cleanup, runtime validation, test hardening, property-based tests, and dependency bumps (Node 26.13.1).

## 1.1.1

### Patch Changes

- Add k6 load test scenarios for the Hono and Effect apps and update workspace tooling and documentation.

## 1.1.0

### Minor Changes

- 9fa8d53: Add Effect HTTP API app and align workspace apps on Effect 4 GA. Refresh vendored Effect and Hono subtrees, unify vendored repo update scripts, and dissolve the former shared core package into the Hono app.
