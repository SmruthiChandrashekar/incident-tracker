# chaos-service

A tiny Express app that pretends to be the Payments API and can be broken on demand. Point a
service's health check URL at it, break it, and watch the incident tracker (or Uptime Kuma) open an
incident; fix it and watch the recovery. See `docs/design.md` section 8.5.

## Run

```sh
cd chaos-service
npm install
npm start        # or: npm run dev (restarts on file changes)
```

It listens on port 4000. Set `PORT` to use another one.

## Routes

| Route | Effect |
|---|---|
| `GET /health` | `200 {"status":"ok","database":"up"}`, or a failure, depending on the mode |
| `POST /chaos/break` | `/health` returns `500 {"status":"error","database":"down"}` |
| `POST /chaos/slow` | `/health` answers healthy, but after 3 seconds |
| `POST /chaos/fix` | back to healthy |

Each `/chaos` route replies with the new mode, e.g. `{"mode":"broken"}`, and every change is
logged. The mode lives in memory, so a restart is healthy again.

```sh
curl -i http://localhost:4000/health
curl -X POST http://localhost:4000/chaos/break
curl -X POST http://localhost:4000/chaos/slow
curl -X POST http://localhost:4000/chaos/fix
```

On Windows PowerShell, use `curl.exe` instead of `curl`.

## With Uptime Kuma

Kuma runs in Docker, so it reaches this app at `http://host.docker.internal:4000/health`, not
`localhost`.
