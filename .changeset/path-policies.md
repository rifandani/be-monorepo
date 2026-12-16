---
"@workspace/effect": patch
---

Apply the Probe policies to each form of a Probe path that the router accepts, for example `/health/live/` and `/HEALTH/live`. These requests now write no Wide Event and use the Bulkhead of the Probes.
