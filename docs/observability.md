# Observability

Both apps send traces, metrics and logs over OTLP to Maple, the Telemetry Backend ([ADR-0011](adr/0011-maple-is-the-telemetry-backend.md)). What each app sends: [`apps/effect/docs/observability.md`](../apps/effect/docs/observability.md) and [`apps/hono/docs/observability.md`](../apps/hono/docs/observability.md).

## Development

1. Install Maple one time: `brew install Makisuo/tap/maple`.
2. Start it: `bun maple:start`. Stop it: `bun maple:stop`. Its log is `~/.maple/maple.log`.
3. Set `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318` in the `.env.dev` of each app. Maple listens only on IPv4, so `127.0.0.1` is the direct address. `localhost` also works.
4. Open the dashboard at `http://127.0.0.1:4318`.

Maple Local needs no ingest key, so leave `OTEL_EXPORTER_OTLP_HEADERS` empty.

## Query from a terminal or an agent

The `maple` CLI prints JSON, so a coding agent can run it and read the result. Add `--format table` for a table that people can read.

```bash
maple services                                          # the services that sent data
maple traces --service @workspace/effect --since 15m    # recent traces
maple traces --service @workspace/effect --errors --since 1h
maple trace <trace-id>                                  # one trace with its spans and logs
maple logs --service @workspace/effect --severity ERROR --since 1h
maple metrics --service @workspace/effect               # the metric names
maple metrics show http.server.request.duration --since 1h
maple diagnose @workspace/effect --since 15m            # errors, latency and logs of one service
maple query "SELECT ServiceName, count() FROM traces GROUP BY ServiceName"
```

Maple Local has no MCP server. Only Maple Cloud has one.

## Production (self-hosted)

Run the same binary on a server that you control. Maple Cloud is not used.

1. Install Maple on the server (macOS or Linux): `curl -fsSL https://maple.dev/cli/install | sh`, or Homebrew.
2. Make two values of 16 or more characters, for example with `openssl rand -hex 24` (hex needs no `%` encoding in a header):
   - `MAPLE_LOCAL_INGEST_KEY`: the apps send it to write telemetry.
   - `MAPLE_LOCAL_ACCESS_TOKEN`: people and agents use it to read telemetry. It also runs raw SQL.
3. Keep both values only on the server and in your password manager. Put them in an env file that only root can read:

   ```bash
   sudo mkdir -p /etc/maple
   sudo tee /etc/maple/maple.env >/dev/null <<'EOF'
   MAPLE_TELEMETRY=off
   MAPLE_LOCAL_INGEST_KEY=<ingest key>
   MAPLE_LOCAL_ACCESS_TOKEN=<access token>
   EOF
   sudo chmod 600 /etc/maple/maple.env
   ```

4. Run Maple as a service that reads this file. On Linux with systemd, write `/etc/systemd/system/maple.service` (get the binary path from `which maple`):

   ```ini
   [Service]
   EnvironmentFile=/etc/maple/maple.env
   ExecStart=/usr/local/bin/maple start --host 0.0.0.0 --advertise-host telemetry.example.com --offline
   Restart=always

   [Install]
   WantedBy=multi-user.target
   ```

   Then run `sudo systemctl enable --now maple`. The service keeps Maple running, so the command has no `-d`.

5. Put a TLS reverse proxy (for example Caddy) in front of port 4318.
6. Set the env values of each app:

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=https://telemetry.example.com
   OTEL_EXPORTER_OTLP_HEADERS=Authorization=Bearer%20<MAPLE_LOCAL_INGEST_KEY>
   ```

   Write `%20` for the space. The Effect app reads `OTEL_EXPORTER_OTLP_HEADERS` as a redacted value. The Hono app does not read it itself: the OpenTelemetry exporters and the evlog OTLP drain read it from the env.

> **Warning:** The apps send only the ingest key. Never put `MAPLE_LOCAL_ACCESS_TOKEN` in an app env. The access token reads all telemetry and runs raw SQL.

### Agent access to production

Give the agent the URL and the access token in its shell env, not in the repo:

```bash
export MAPLE_LOCAL_URL=https://telemetry.example.com
export MAPLE_LOCAL_ACCESS_TOKEN=<access token>
maple traces --errors --since 1h
```
