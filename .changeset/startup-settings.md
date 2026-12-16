---
"@workspace/effect": patch
---

When the Effect app starts with missing or invalid settings, one failure now names all of them. Before, the app stopped at the first group of settings with an error.

The app also refuses an invalid `PORTLESS_URL`. Before, it used `APP_URL` in its place and gave no message. It still uses `APP_URL` when `PORTLESS_URL` is absent.
