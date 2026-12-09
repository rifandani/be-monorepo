---
status: accepted
---

# Agent-facing responses link to the next step

An agent that reads an `llms` page or a Refusal must find the next action in that response. Without links, it must guess a path or read all of the OpenAPI document. We decide that agent-facing responses in `apps/hono` give the next valid actions as absolute links, and that the links come from the contract, not from hand-written strings.

- `/llms.txt` and `/llms-auth.txt` end with a `## Next actions` section. Each action is `- METHOD [title](absolute URL)`. `/llms-docs` returns JSON with a `links` field of `{ href, method, title }`.
- A Refusal that `app.ts` writes has a `docs` field: the absolute URL of the `llms` index ([ADR-0007](./0007-failures-have-three-classes.md)). An Infrastructure Fault or a Defect has no `docs` link, because a change to the request cannot repair it.

## Links come from the contract

- The app links come from the OpenAPI document that `@hono/zod-openapi` makes from the registered routes. The auth links come from the document that Better Auth makes. The `llms` pages read these documents only to write links. No route, handler or schema reads them as input ([ADR-0006](./0006-one-capability-contract-feeds-http-cli-and-mcp.md)).
- The `docs` link and the `/llms.txt` route use one constant, so they cannot be different.
- Do not write the path of an operation by hand in a link. If an operation is not in a contract, no link points to it.
- The links are in contract order. They do not select one step of a flow. The agent reads the titles to select the next step.

When `apps/effect` serves `llms` pages, the same rules apply, with links from its `HttpApi` contract.

## References

- [HATEOAS](https://ratstack.sh/lore/hateoas)
- [Two lines of curl is a front door](https://ratstack.sh/lore/two-lines-of-curl-is-a-front-door)
