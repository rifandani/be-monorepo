---
status: accepted
---

# Follow the default Bulletproof boundaries

We use the built-in `bulletproof` preset of fallow with its default zones and import rules, and we moved the source files to its folders. Custom zones that keep the old structure would let the old dependencies stay.

- `app` composes features and server infrastructure.
- Each `features/<name>` owns one feature. It can import from `server` and `shared`, but not from another feature.
- `server` can import from `shared`.
- `shared` imports from no other zone.

This applies to both apps and to `packages/load`. Each analyzed source file must be in a zone. Only named config files and external test folders can be outside. The root command and CI run the boundary check of each workspace. When a check fails, change the dependency. Do not add an exception to the rules.

Examples of the split: in Hono, `server` owns the Better Auth instance and the auth feature registers the routes. In Effect, `app` binds the health handlers and gives the probe policy to `server`.

Reference: [Fallow architecture boundaries](https://fallow.tools/docs/analysis/boundaries/).
