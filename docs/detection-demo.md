# Demo: automatic incident detection

This walks through the Phase 8 features end to end: the built-in health checker opens an
incident by itself, a webhook and Uptime Kuma report the same outage, and the incident
collects all three on one timeline. Design: [design.md section 8](design.md).

You need: MongoDB, the API (`server`, port 5000), the web app (`client`, port 5173), the
chaos service (`chaos-service`, port 4000) and, for part 3, Docker Desktop.

## 0. Set up

1. In `server/.env`, set `ALERT_API_KEY` to a random string of at least 16 characters
   (see `server/.env.example`). Restart the server.
2. Start the chaos service: `cd chaos-service`, `npm install`, `npm run dev`.
   Check it: open <http://localhost:4000/health>. It should say `"status":"ok"`.
3. In the web app, open **Services → Add service**:
   - Name: `Payments API`
   - Health check URL: `http://localhost:4000/health`

   Within 30 seconds its health turns **Up**, with the response time.

## 1. The health checker opens an incident by itself

1. Break the service (PowerShell):

   ```powershell
   Invoke-RestMethod -Method Post http://localhost:4000/chaos/break
   ```

2. Watch **Services**: the error `HTTP 500 (database: down)` shows on the next check. After
   3 failed checks in a row (about 90 seconds) the health turns **Down**.
3. Open **Incidents**: a new **SEV1 "Health check failing: Payments API"** with a
   🤖 Health check badge, assigned to the service owner, reported by System Monitor.
4. Wait a few more checks: no second incident appears. Repeated failures are the same outage.

## 2. Send an alert through the webhook (Postman or PowerShell)

`POST http://localhost:5000/api/alerts`, header `X-Alert-Key: <your ALERT_API_KEY>`, body:

```json
{
  "service": "Payments API",
  "status": "firing",
  "title": "Checkout error rate above 20%",
  "severity": "SEV1",
  "message": "Grafana: 23% of checkouts failing",
  "dedupKey": "down"
}
```

The same request from PowerShell:

```powershell
$key = (Select-String -Path server/.env -Pattern '^ALERT_API_KEY=(.+)$').Matches[0].Groups[1].Value
$body = @{ service = 'Payments API'; status = 'firing'; title = 'Checkout error rate above 20%'
           severity = 'SEV1'; message = 'Grafana: 23% of checkouts failing'; dedupKey = 'down' } | ConvertTo-Json
Invoke-RestMethod -Method Post http://localhost:5000/api/alerts -Headers @{ 'X-Alert-Key' = $key } `
  -ContentType 'application/json' -Body $body
```

`"dedupKey": "down"` means "this is the same outage the health checker found", so the answer
is `200` with `"created": false`, and the incident's timeline gets an
"Alert from a webhook" entry. Without a `dedupKey`, alerts with the same title share their
own incident (`201` the first time).

| Try | Result |
|---|---|
| Wrong or missing `X-Alert-Key` | `401` |
| `"service": "Nope"` | `404 No service named "Nope"` |
| `"status": "resolved"` | Records a recovery on the open incident |

## 3. Uptime Kuma reports the same outage

1. Start Docker Desktop, then from the repo root: `docker compose up -d`.
2. Open <http://localhost:3001> and create the admin account (it stays on your computer).
3. **Settings → Notifications → Setup Notification**:
   - Notification Type: **Webhook**
   - Post URL: `http://host.docker.internal:5000/api/alerts/uptime-kuma`
   - Request Body: **Preset - application/json**
   - Additional Headers: `{"X-Alert-Key": "<your ALERT_API_KEY>"}`
   - Click **Test**. Kuma should say it was sent (our API answers its test with "ignored").
   - Save.
4. **Add New Monitor**:
   - Monitor Type: HTTP(s)
   - Friendly Name: `Payments API` (**must match the service name in the app**)
   - URL: `http://host.docker.internal:4000/health`
     (inside Docker, `localhost` is the container itself)
   - Heartbeat Interval: 20 seconds, Retries: 0
   - Notifications: tick the webhook you just made. Save.
5. If the service is still broken, Kuma marks it **Down** and sends a notification. The open
   incident gets "Alert from Uptime Kuma: …" and its alert count goes up. **Still one
   incident.** (If you fixed it already, break it again and wait.)

## 4. Recovery

1. Someone picks it up: open the incident and click **Move to Investigating**.
2. Fix the service:

   ```powershell
   Invoke-RestMethod -Method Post http://localhost:4000/chaos/fix
   ```

3. After 2 healthy checks the health checker adds "Recovery reported by the health check" and
   moves the incident to **Monitoring**. Kuma's "Up" notification adds its own recovery note.
4. The incident is **not** resolved automatically. A person still has to resolve it with the
   root cause and resolution, as with any incident.

## Also try

- `POST /chaos/slow`: `/health` answers after 3 seconds (over the 2-second threshold). After
  3 slow checks, a **SEV3 "High response time"** incident opens and the service shows
  **Degraded**.
- Resolve the incident while the service is still broken: the checker alerts again every
  20 checks (about 10 minutes), which opens a new incident, because the problem isn't over.
