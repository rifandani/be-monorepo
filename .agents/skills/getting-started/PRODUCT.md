# Product

The root `product.md` describes the **template**, not the user's product. Rewrite it for the user's project. Keep the headings and their order. They come from the Kiro `product.md` format:

```
# Product
## Vision
## Users
## Core features
## Business rules
## Non-goals
## Success metrics
```

Interview the user one section at a time, in this order. For each section, read the template text first, then suggest an answer from the defaults below. When the user does not know an answer yet, write the suggested answer and record the section as open.

## Sections

| Section | What it holds | Suggested answer |
| --- | --- | --- |
| Vision | 1–3 sentences: why the project exists | A draft from the description in step 1 |
| Users | Each user and their main problem. If there is more than one user, a priority order that decides conflicts. | The user's own users. Keep the coding agent user if the user keeps `AGENTS.md` and the quality gates. |
| Core features | What the project does **today**, not the plans | The features in `src/features/` of each kept app. Remove the features of each removed app. |
| Business rules | The domain logic that the code must respect, one line for each rule | Two parts: the rules of the user's domain, and one line with a link for each ADR that the user kept in step 3 |
| Non-goals | What the project will not build, by decision | The template list. The user keeps or removes each line, then adds the non-goals of the domain. |
| Success metrics | Each metric with a target that can be measured | The quality gates, if the user keeps the CI. Then ask for the product outcomes. |

## Rules that depend on the apps

- The template calls `apps/effect` the target app and `apps/hono` the legacy app. If the user keeps both apps, ask whether this is still true. The business rule "new features go in `apps/effect` only" and the "Hono parity" metric stay only if it is.
- If the user keeps one app, remove each line that names the other app.

## Links

`product.md` links to a glossary or an ADR and does not copy its text. When the user removes an ADR or a glossary in step 3, remove its link from `product.md`.
