---
"@workspace/effect": minor
---

Log one evlog Wide Event for each request (`evlog/effect`, ADR-0002). The router's own log line is gone. `onError` records the failure on the event and sets the level of its failure class. The event has the `x-request-id` of the response. A Probe gives no event. A new optional `WIDE_EVENT_INFO_SAMPLE_RATE` (0–100, default `100`) sets the percentage of `info` events to keep. Set `10` in production. A failed or slow request is always kept.
