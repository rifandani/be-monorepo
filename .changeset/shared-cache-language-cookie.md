---
"@workspace/effect": patch
---

The Effect app no longer sends the `language` cookie with a response that a shared cache can keep (`/llms.txt`, `/robots.txt` and `/.well-known/api-catalog`). Before, a CDN could give the language of one client to other clients.
