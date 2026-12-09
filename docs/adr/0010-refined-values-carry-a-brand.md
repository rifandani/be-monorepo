---
status: accepted
---

# Refined values carry a brand

The config schemas checked that each admission limit is an integer that is more than 0 ([ADR-0009](./0009-resilience-policy.md#admission-control-bulkheads-and-backpressure)), but after the parse the type was a plain `number`. Thus an unchecked `0` or `-1` could go where the middleware expected a checked limit.

We decide that a refined schema carries a brand when its value goes on through our code: `Schema.brand("Capacity")` in Effect, `.brand<"Capacity">()` in Zod. Only a decode, `make` or `parse` gives a value of that type, and each one runs the check. Thus the compiler keeps the proof of the check.

- **Brand a refined value only when a function of ours asks for the brand.** Do not brand a value that goes to a library and stops there (for example `DATABASE_URL` or `PORT`). The brand would only add a parse to each test that builds a config. Do not brand a value that our own constructor fills in.
- **One concept, one schema for each app.** Name the brand with the domain noun in PascalCase. Both apps use the same brand name.
- **No casts** (`as Capacity`). A cast removes the check that the brand proves. Defaults, tests and arbitraries also use `make` or `parse`. A test that needs a value that breaks the rule tests the decode, not the code after it.

## Considered options

- **Runtime checks only.** Rejected: a value that skipped the parse had the same type as a checked value.
- **Hand-written brands and type guards.** Rejected: a guard and its type can drift apart. `Schema.brand` and Zod `.brand()` put the check and the type in one declaration.
- **Brand each refined schema.** Rejected: each test that builds a config would parse each field with no gain.
- **`Schema.Opaque` classes.** Rejected for scalars: a class for each number or string.

## Consequences

- A brand is type-only. The runtime value does not change.
- A branded value is assignable to its base type, so code that reads it as a `number` needs no change.
- No lint rule enforces this ADR. A refined value with no brand that goes on through our code, or a cast to a brand, is a review finding.
