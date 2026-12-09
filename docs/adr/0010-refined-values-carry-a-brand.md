---
status: accepted
---

# Refined values carry a brand

The config schemas checked that each admission limit is an integer that is more than 0 ([ADR-0009](./0009-resilience-policy.md#where-the-limits-are)). But after the parse, the type of the limit was a plain `number`. Thus any unchecked number, also `0` or `-1`, could go where the admission middleware expected a checked limit. The check was real, but the type forgot it.

We decide that a refined value carries a brand. A refined schema is a schema with a rule, for example `Schema.Int.check(Schema.isGreaterThan(0))` (Effect) or `z.coerce.number().int().positive()` (Zod). When the value of a refined schema goes on through our code, the schema also carries a brand:

- Effect: `.pipe(Schema.brand("Capacity"))`. The type is `number & Brand<"Capacity">`.
- Zod: `.brand<"Capacity">()`. The type is `number & z.$brand<"Capacity">`.

Only a decode (Effect `Config.schema`, `Schema.decodeUnknown*`, `schema.make`) or a parse (Zod `schema.parse`) gives a value of that type, and each one runs the check. Thus the compiler keeps the proof of the check, and a value that skipped the check does not compile.

## Decisions

- **Brand each refined schema whose value goes on through our code.** The value must reach a function of ours whose parameter type asks for the brand. The current brand is `Capacity`: the number of slots of a bulkhead.
  - `apps/effect`: `Capacity` in `src/shared/config.ts`. `MAX_IN_FLIGHT_REQUESTS` and `MAX_IN_FLIGHT_PROBES` decode with it, and `admission` in `src/server/admission.ts` takes `Capacity`.
  - `apps/hono`: `capacitySchema` in `src/shared/schemas/capacity.ts`. `ENV` parses `MAX_IN_FLIGHT_REQUESTS` and `MAX_IN_FLIGHT_PROBES` with it, and `admissionMiddleware` takes `Capacity`.
- **Do not brand a value that goes to a library and stops there.** Examples: the non-empty env strings of `apps/hono` (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `APP_URL`) and its `PORT`. The rule makes the app fail at boot when the value is missing. No function of ours needs the proof, so a brand would only add a parse in each test that builds an `AppConfig`. When a function of ours starts to need the proof, add a brand.
- **Do not brand a schema that our code fills in.** Example: `retryAfterSeconds: Schema.Int` in `CircuitOpen`. The constructor of the error runs the check, and the value goes into a header.
- **One concept, one schema for each app.** Name the brand with the domain noun in PascalCase. Export the schema and its type (Effect: `export type Capacity = typeof Capacity.Type`, Zod: `export type Capacity = z.infer<typeof capacitySchema>`). Use the same schema in each place where the concept occurs. The two apps use different schema libraries, so each app has its own schema, but the brand name is the same.
- **Make branded values only with a decode, `make` or `parse`.** Do not use a cast (`as Capacity`). A cast removes the check that the brand proves. A default value also goes through `make` or `parse` (`Capacity.make(256)`, `capacitySchema.parse(256)`).
- **Tests build valid values with `make` or `parse`.** For example, `capacitySchema.parse(1)`. A bad value in a test then fails at once, not later in the test. Arbitraries map through `make` or `parse` (`fc.integer({ min: 1 }).map((n) => capacitySchema.parse(n))`). A test that needs a value that breaks the rule tests the decode, not the code after it.

## Considered Options

- **Runtime checks only, no brand** (the old approach). Rejected. The type said `number`, so a value that skipped the parse had the same type as a checked value.
- **Hand-written brands (`number & { readonly __brand: "Capacity" }`) and type guards.** Rejected. A type guard and its type can drift apart. `Schema.brand` and Zod `.brand()` put the check and the type in one declaration.
- **Brand every refined schema, also the env values that go to a library.** Rejected. The tests that build an `AppConfig` would call `parse` for each field with no gain.
- **Opaque classes (`Schema.Opaque`) for each value.** Rejected for scalar values. They add a class for each string or number.

## Consequences

- A brand is type-only. The value at runtime, in the env and on the wire, does not change.
- A branded type is assignable to its base type. Code that reads a `Capacity` as a `number` (for example `Semaphore.make`) needs no change.
- A test of the admission middleware cannot give it a capacity of `0`. The test of the probe rejection count fills the one probe slot with a held probe, and then sends a second probe.
- No lint rule enforces this ADR. A refined schema without a brand, on a value that goes on through our code, is a review finding. A cast to a branded type is also a review finding.
