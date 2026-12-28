---
"@workspace/effect": patch
---

The Effect app and its CLI start faster on Node, because they no longer load the Redis client that they do not use. Caches can now keep the `/openapi/docs` page for one hour, so a second visit does not download the Scalar script again.
