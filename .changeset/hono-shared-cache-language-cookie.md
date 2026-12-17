---
"@workspace/hono": patch
---

The Hono app no longer sends a `language` cookie. Before, a CDN could give the language of one client to other clients through `/llms.txt`, `/llms-docs` and `/llms-auth.txt`.
