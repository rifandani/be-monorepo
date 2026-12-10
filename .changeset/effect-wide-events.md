---
"@workspace/effect": minor
---

Log one evlog Wide Event for each request (`evlog/effect`, ADR-0002). The router's own log line is gone. `onError` records the failure on the event and sets the level of its failure class. The event has the `x-request-id` of the response. A Probe gives no event. With `NODE_ENV=production`, 10% of `info` events are kept. A failed or slow request is always kept.
