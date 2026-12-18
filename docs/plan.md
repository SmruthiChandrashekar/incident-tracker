# Build Plan

Ten phases. Each phase ends with something that works, is tested, and is committed.
The design is in [design.md](design.md); this file says the order to build it in.

**Rhythm for every phase**

1. Build it in Code0, one step at a time. Read every diff before accepting it.
2. Run the "Done when" checks yourself.
3. Commit and push (Code0's index updates from commits).
4. If the phase is marked 📸, fill in an entry in [code0-log.md](code0-log.md).
5. Get the phase reviewed, fix what the review finds, then move on.

All ten phases are required. Build them in order: each phase depends on the ones before it.

---

## Phase 1 — Foundation 📸

**Goal:** an Express 5 server skeleton with config, MongoDB connection, logging, central
error handling, a health route, linting and a working test setup.

**Code0:** Planned mode (plan reviewed and approved before any file changes).

Steps:
1. Root: `.gitignore` (node_modules, .env, coverage, dist), `.editorconfig`.
2. `server/package.json` with `"type": "module"`, scripts `dev` (`node --watch src/server.js`),
   `start`, `test` (`vitest run`), `lint`, `format`. Dependencies: express@5, mongoose,
   dotenv, zod, pino, pino-http, cors, helmet. Dev: vitest, supertest,
   mongodb-memory-server, eslint, prettier, pino-pretty.
3. `src/config/env.js`: load `.env`, validate with Zod (`NODE_ENV`, `PORT`, `MONGODB_URI`,
   `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_ORIGIN`); exit with a clear message if invalid.
   `.env.example` with safe placeholder values.
4. `src/lib/logger.js` (pino; pretty output in development).
5. `src/config/db.js`: `connectDB()` / `disconnectDB()`.
6. `src/utils/AppError.js`: `new AppError(status, code, message, details?)`.
7. `src/middleware/notFound.js` and `src/middleware/errorHandler.js` producing the error
   shape in design.md §7 (handles AppError, Zod errors, Mongoose CastError → 400,
   ValidationError → 400, duplicate key 11000 → 409, everything else → 500 without stack).
8. `src/routes/health.routes.js`: `GET /api/health` → `200 { status: "ok", database: "up", uptime }`
   or `503 { status: "degraded", database: "down" }`.
9. `src/app.js` builds the app (helmet, cors, json body limit, pino-http, routes, 404,
   error handler) without calling `listen`. `src/server.js` connects to MongoDB, then
   listens; handles SIGINT/SIGTERM by closing the server and DB connection.
10. Tests: `tests/setup.js` starts mongodb-memory-server; `tests/health.test.js` checks
    `/api/health` returns 200 with `database: "up"`, and an unknown route returns 404 in
    the standard error shape.
11. ESLint (flat config) + Prettier config.

**Done when:**
- `npm run dev` in `server/` starts and logs "connected to MongoDB" and the port.
- `GET http://localhost:5000/api/health` returns `{ "status": "ok", "database": "up", ... }`.
- `GET http://localhost:5000/api/nope` returns 404 `{ "error": { "code": "NOT_FOUND", ... } }`.
- Stopping MongoDB makes `/api/health` return 503 (then start it again).
- `npm test` passes. `npm run lint` passes.
- Starting with a missing `MONGODB_URI` fails with a readable message.

---

## Phase 2 — Accounts and login

**Code0:** Normal mode, small prompts. Ask Code0 to explain the JWT middleware line by line.

Steps:
1. `User` model (design §6), password never returned.
2. Zod schemas; `auth.service.js` (register, login, hash with bcryptjs, sign JWT);
   controller; routes `POST /auth/register`, `POST /auth/login`.
3. `middleware/auth.js` (verify Bearer token, load user, 401 otherwise); `GET /auth/me`;
   `GET /users`.
4. Tests: register, duplicate email → 409, wrong password → 401, `/me` with and without token.

**Done when:** register/login/me work in Postman or Thunder Client; tests pass.

---

## Phase 3 — Services

**Code0:** Normal mode.

Steps:
1. `Service` model with `health` sub-document.
2. CRUD routes, controller, service layer, Zod validation (healthCheckUrl must be http/https).
3. Delete blocked when the service has unresolved incidents (409). (Write the check now;
   it is tested properly once incidents exist in phase 4.)
4. Tests: create, duplicate name → 409, invalid URL → 400, edit, delete.

**Done when:** all service routes work; tests pass.

---

## Phase 4 — Incidents core

**Code0:** Planned mode (largest backend piece).

Steps:
1. `Counter` model + `nextIncidentNumber()`.
2. `Incident` model with embedded timeline and indexes (design §6).
3. `incident.service.js`: create (default assignee = service owner, SEV1 needs assignee,
   `created` timeline entry), list (filters, title search, paging, newest first),
   get one (populated), update (title/description/severity/assignee, each change logged,
   read-only when resolved).
4. Routes + controller + Zod schemas (including ObjectId validation).
5. Tests for each rule above, plus "service delete blocked by open incident".

**Done when:** incidents can be created, listed with filters, viewed and edited; timeline
entries appear for each change; tests pass.

---

## Phase 5 — Workflow rules and stats 📸

**Code0:** Test Writer specialist for the rule tests.

Steps:
1. `POST /incidents/:id/status` implementing the transition map, resolve requirements,
   `resolvedAt` set/cleared, reopen logged (design §5 rules 1, 2, 5, 8).
2. `POST /incidents/:id/notes`.
3. `GET /stats` (design §4.6).
4. Ask Test Writer for tests covering every allowed and rejected transition; review them
   and confirm each one really tests the rule (break a rule on purpose and watch a test fail).

**Done when:** every rule in design §5 has at least one passing test.

---

## Phase 6 — Frontend foundation

**Code0:** Normal mode.

Steps:
1. Vite + React app in `client/`, Tailwind, React Router, ESLint.
2. `api/client.js`: one fetch wrapper (base URL from env, adds token, parses the standard
   error shape, throws a typed error, logs out on 401).
3. `AuthContext` (user, token, login, register, logout); protected routes.
4. Login and Register pages with field errors; app layout with navigation.

**Done when:** you can register, log in, log out from the browser; an expired token
returns you to the login page; API errors show readable messages.

---

## Phase 7 — Frontend screens 📸

**Code0:** Normal mode to build; Bug Hunter for the first real bug.

Steps:
1. Services page (list with health dots, create/edit form, delete with confirmation).
2. New Incident form (assignee defaults to service owner).
3. Incidents list (filters, search, paging, severity badges).
4. Incident detail (header, status stepper, actions, timeline, notes, resolve form).
5. Dashboard (stats from `/stats`).
6. Loading, empty and error states everywhere.

**Done when:** the full flow works in the browser: report → investigate → note → resolve
→ reopen, and the dashboard numbers change accordingly.

---

## Phase 8 — Automatic detection

**Code0:** Planned mode; Test Writer for `decide()`; Graph tab screenshot.

Steps:
1. `chaos-service/` (design §8.4).
2. `monitor/alerts.js`: `raiseAlert()` and `recordRecovery()` (design §8.1) + tests.
3. `monitor/decide.js` (pure) + thorough unit tests.
4. `monitor/healthChecker.js`: timer, fetch with timeout and timing, saves `service.health`,
   calls `decide`, acts on the result. Started from `server.js` (not in tests).
5. System Monitor user created on startup if missing.
6. `POST /api/alerts` webhook with `X-Alert-Key` and dedup + tests.
7. Services page shows live health; incident detail shows source and alert count.
8. `docker-compose.yml` that runs Uptime Kuma; set up a monitor for the chaos service
   with a Webhook notification to our app.
9. Capture a real Kuma test notification (or read Kuma's docs) to learn its payload, then
   write the adapter `POST /api/alerts/uptime-kuma` + tests using that captured payload.

**Done when:** `POST /chaos/break` opens one incident within ~90 s, repeated failures do
not create duplicates, `POST /chaos/fix` logs recovery, the webhook works from Postman,
and Uptime Kuma's alert for the same outage is added to that incident's timeline
(not a second incident).

---

## Phase 9 — AI assistance

**Code0:** Normal mode. Ask it what happens when the AI returns invalid output.

Steps:
1. `ai/` module using Google Gemini (`@google/genai`); disabled without `GEMINI_API_KEY`.
2. `GET /ai/status`, `POST /ai/triage`, `POST /incidents/:id/ai/postmortem`,
   `POST /incidents/:id/ai/summary`, all output validated with Zod.
3. UI: "Suggest" on the New Incident form, "Draft with AI" in the resolve form,
   "Catch me up" on the incident page. Hidden when AI is disabled.
4. Tests with the AI client mocked (valid output, invalid output, API error).

**Done when:** suggestions work with a key, the app works normally without one, and bad
AI output never breaks a page.

---

## Phase 10 — Polish and submit 📸📸

**Code0:** Security Reviewer + PR Reviewer (fix what they find); Functions tab trace of
"resolve incident" for interview prep.

Steps:
1. `server/scripts/seed.js` (`npm run seed`): users, services, ~10 incidents in every
   status and severity, including resolved ones with realistic root causes.
2. Run Security Reviewer and PR Reviewer; fix findings.
3. `docs/testing.md`: manual test checklist + results.
4. README: name and description, features, tech stack (MERN first), architecture diagram,
   setup and run instructions, screenshots or demo video, Code0 section (from
   code0-log.md), known limitations, future work.
5. Optional: deploy (Render + MongoDB Atlas + static client) and add the link.
6. Final check: clone into a fresh folder, follow the README exactly, confirm it works.

**Done when:** a stranger can clone the repo, follow the README, and see the app working
in five minutes.
