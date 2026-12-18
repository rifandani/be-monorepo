# Engineering Practice

How this repo tests and verifies its code, in all apps and packages, and how its agent skills start. The testing and verification ADRs in [`docs/adr/`](./adr/) and the guides in [`docs/`](./) use these words.

## Language

### Test doubles

**Network Boundary**: The place where a request leaves the process. A fake at this place lets the code that builds and parses the request run. See [ADR-0001](./adr/0001-unit-tests-are-pure-module-logic-and-api-routes-only.md). _Avoid_: transport mock, HTTP mock

**Module Boundary**: The place where a fake replaces an import. A fake at this place skips all that the replaced module does. _Avoid_: module mock (as the name of the place)

### Runtime verification

See [`testing.md`](./testing.md#verifyeffect).

**Verify Surface**: One named part of the running `effect` app that `verify:effect` checks from outside: the Probes, the MCP Health Surface, discovery, the Middleware Chain or the CLI Health Command. The command, its code and its evidence call it only "surface", but it is not the surface of [ADR-0006](./adr/0006-one-capability-contract-feeds-http-cli-and-mcp.md), which is a projection of the contract. _Avoid_: surface (alone, in other text)

### Mutation testing

**Mutation Scope**: The set of source files that mutation testing changes. See [ADR-0002](./adr/0002-mutation-testing-is-advisory.md). _Avoid_: mutate list, Stryker files

**Hand-confirmed**: Said of a surviving mutant that a person reproduced in isolation and then acted on. Until then, a surviving mutant is a candidate, not a finding. _Avoid_: verified, real survivor

### Property tests

**Replay Line**: The one command that a failed property test prints, which runs that test again with the seed that failed. See [ADR-0005](./adr/0005-property-based-tests.md). _Avoid_: repro command, seed line

### Spec Checks

See [ADR-0012](./adr/0012-spec-checks-use-everystate.md) and [`spec-checks.md`](./spec-checks.md).

**Design Spec**: The TLA+ model of one design: a `.tla` file and its `.cfg` file. _Avoid_: model, TLA model

**Spec Check**: One everystate run on a **Design Spec**, at stated bounds. It verifies the design, not the code. _Avoid_: model check

**Conformance Check**: A check that a trace of one run of the real code takes only the steps that a **Design Spec** allows. _Avoid_: trace validation

**Broken Config**: A `.cfg` that turns off one guard of a **Design Spec**, on which the **Spec Check** must fail. _Avoid_: mutant, negative spec

### Agent skills

**Manual Skill**: A skill that an agent cannot start by itself. A person calls it, or a **Router Skill** or a doc points to its file. _Avoid_: disabled skill, user-only skill

**Router Skill**: The one automatic skill of a group of skills, and the entry point to its **Manual Skills**. _Avoid_: entry skill, index skill, overview skill
