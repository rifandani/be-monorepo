# Observability

Both apps send traces, metrics and logs over OTLP to Maple, the Telemetry Backend ([ADR-0011](adr/0011-maple-is-the-telemetry-backend.md)). For what each app sends, see [`apps/effect`](../apps/effect/docs/observability.md) and [`apps/hono`](../apps/hono/docs/observability.md).

## Development

1. Install Maple one time: `brew install Makisuo/tap/maple`.
2. Run `bun maple:start` (stop: `bun maple:stop`, log: `~/.maple/maple.log`).
3. In the `.env.dev` of each app, set `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318`. Leave `OTEL_EXPORTER_OTLP_HEADERS` empty.
4. Open the dashboard at `http://127.0.0.1:4318`.

## Query

The `maple` CLI prints JSON, so an agent can read it. Add `--format table` for people.

```bash
maple traces --service @workspace/effect --errors --since 1h
maple trace <trace-id>                          # spans and logs of one trace
maple logs --service @workspace/effect --severity ERROR --since 1h
maple diagnose @workspace/effect --since 15m    # errors, latency and logs
```

Run `maple --help` for all commands (`services`, `metrics`, `query`, ...). Maple Local has no MCP server.

## Production (self-hosted)

1. Install Maple on the server: `curl -fsSL https://maple.dev/cli/install | sh`.
2. Make two keys with `openssl rand -hex 24`. Put them in `/etc/maple/maple.env` (mode `600`, owner root):

   ```bash
   MAPLE_TELEMETRY=off
   MAPLE_LOCAL_INGEST_KEY=<ingest key>      # apps use it to write
   MAPLE_LOCAL_ACCESS_TOKEN=<access token>  # people and agents use it to read and run SQL
   ```

3. Run Maple as a systemd service that reads this file:

   ```ini
   [Service]
   EnvironmentFile=/etc/maple/maple.env
   ExecStart=/usr/local/bin/maple start --host 0.0.0.0 --advertise-host telemetry.example.com --offline
   Restart=always

   [Install]
   WantedBy=multi-user.target
   ```

   Then run `sudo systemctl enable --now maple`.

4. Put a TLS reverse proxy (for example Caddy) in front of port 4318.
5. In the env of each app, set:

   ```bash
   OTEL_EXPORTER_OTLP_ENDPOINT=https://telemetry.example.com
   OTEL_EXPORTER_OTLP_HEADERS=Authorization=Bearer%20<ingest key>
   ```

> **Warning:** Never put `MAPLE_LOCAL_ACCESS_TOKEN` in an app env. It reads all telemetry and runs raw SQL.

To let an agent query production, set `MAPLE_LOCAL_URL` and `MAPLE_LOCAL_ACCESS_TOKEN` in its shell env, not in the repo.
