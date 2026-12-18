# Incident Tracker

An incident management app for DevOps and engineering teams, built with the **MERN stack**
(MongoDB, Express.js, React.js, Node.js).

When something breaks in production, small teams usually coordinate in scattered chat threads.
Nobody is sure who owns the problem, what has already been tried, or why it happened once it's
fixed. Incident Tracker gives the team one place to **report** an incident (or have one opened
automatically when a service goes down), **route** it to the service owner, **record** every step
on a timeline, and **close** it only with a written root cause, so the same outage doesn't happen
twice.

![Dashboard](docs/screenshots/dashboard.png)

## Contents

- [Features](#features)
- [Technologies](#technologies)
- [Architecture](#architecture)
- [Setup and installation](#setup-and-installation)
- [Running the application](#running-the-application)
- [Testing](#testing)
- [Screenshots](#screenshots)
- [AI development experience: how I used Code0](#ai-development-experience-how-i-used-code0)
- [Known limitations and future work](#known-limitations-and-future-work)

## Features

**Accounts**
- Register and log in. Sessions use a JWT; an expired token sends you back to the login page.
- Login is rate limited, and it takes the same time for an unknown email as for a wrong password,
  so nobody can find out which emails have accounts.

**Services**
- Each part of the product (Payments API, Search, ...) is a service with an **owner**.
- An optional health-check URL lets the app watch the service (see automatic detection below).

**Incidents**
- Report an incident with a service, a severity (SEV1 critical to SEV4 cosmetic), a title and a
  description. It's assigned to the service owner unless you choose someone else.
- Work it through `open → investigating → identified → monitoring → resolved`. Only sensible moves
  are allowed (you can't jump from open straight to resolved).
- **Every change goes on a timeline**: status changes, severity changes, reassignments and notes,
  with who did it and when.
- Resolving needs a written **root cause** and **resolution**. Resolved incidents can be reopened.
- If two people change the same incident at the same moment, the second one gets a clear
  "changed by someone else, reload" message instead of silently overwriting the first
  (optimistic concurrency).
- Search, filter (status, severity, service, assigned to me) and page through incidents.

**Dashboard**
- Open incidents by severity, average time to resolve, the service with most incidents this month,
  the oldest unresolved incident, and what's assigned to you.

**Automatic detection**
- A **health checker** calls each service's health URL every 30 seconds. After 3 failures in a row
  it opens a SEV1 incident by itself; after 3 slow answers, a SEV3. When the service recovers, the
  timeline says so, and an incident someone is already working on moves to monitoring. A person
  still resolves it with the root cause.
- An **alert webhook** (`POST /api/alerts`) lets any monitoring tool open incidents, protected by a
  secret header key. Repeated alerts about the same problem are added to the one open incident
  instead of creating duplicates.
- A ready-made adapter for **Uptime Kuma** (`POST /api/alerts/uptime-kuma`), runnable with Docker.
- A small **chaos service** (`chaos-service/`) that you can break, slow down and fix on demand, to
  demo detection. See [docs/detection-demo.md](docs/detection-demo.md).

**AI assistance (optional, Google Gemini)**
- **Suggest severity and service** on the new-incident form.
- **Draft with AI** writes the root cause and resolution from the timeline when you resolve.
- **Catch me up** summarises an incident and suggests next steps for someone joining late.
- The AI only suggests; a person decides and nothing is saved without them. Every answer is
  checked against a schema, and if the AI fails or answers badly the screen just says it couldn't
  make a suggestion. Without an API key the AI buttons are hidden and everything else works.

## Technologies

| Layer | Technology |
|---|---|
| Database | **MongoDB** with Mongoose 9 |
| Backend | **Node.js** 22, **Express** 5 (ES modules) |
| Frontend | **React** 19, Vite, React Router 7, Tailwind CSS 4 |
| Validation | Zod 4 (request bodies, environment variables and AI answers) |
| Auth | JSON Web Tokens + bcrypt, express-rate-limit |
| Logging | pino (tokens and alert keys are redacted) |
| AI | Google Gemini via the official `@google/genai` SDK |
| Monitoring | Built-in health checker, alert webhook, Uptime Kuma (Docker) |
| Testing | Vitest, Supertest, mongodb-memory-server |
| Code quality | ESLint, Prettier |

## Architecture

```
┌────────────── client (React + Vite) ──────────────┐
│ pages → components → api client (fetch wrapper)    │
└───────────────────────┬────────────────────────────┘
                        │ JSON over HTTP (JWT)
┌───────────────────────▼──────── server (Node + Express) ───────────────┐
│ routes → middleware (auth, validate) → controllers → services → models │
│                                   │                                    │
│            monitor/ (health checker, raiseAlert)   ai/ (Gemini)        │
└───────────────┬───────────────────────────┬────────────────────────────┘
                │                           │ GET /health every 30 s
          ┌─────▼─────┐              ┌──────▼────────┐        ┌─────────────┐
          │  MongoDB  │              │ chaos-service │◀───────│ Uptime Kuma │
          └───────────┘              └───────────────┘ checks │  (Docker)   │
                                                              └──────┬──────┘
                                         webhook → POST /api/alerts/uptime-kuma
```

The server is split into layers, each with one job:

- **routes** map a URL to a controller and choose the middleware (login check, validation).
- **controllers** read the request, call a service and send the response.
- **services** hold the business rules. They don't know about HTTP, so they are easy to test.
- **models** are the Mongoose schemas.

Every error comes back in one shape, `{ error: { code, message, details } }`, so the screens can
show field errors next to the right input.

Code0's Graph view drew the same structure from the code itself:

![Code0 Graph view of the modules](docs/screenshots/architecture-graph.png)

The full design (business rules, API, data model, decisions and their reasons) is in
[docs/design.md](docs/design.md), and the build plan, phase by phase, is in
[docs/plan.md](docs/plan.md).

```
incident-tracker/
├── server/          Express API: src/ (routes, controllers, services, models, monitor, ai), tests/
├── client/          React app: src/ (pages, components, hooks, api)
├── chaos-service/   A tiny service you can break on purpose, for detection demos
├── docker-compose.yml   Uptime Kuma
└── docs/            design, plan, Code0 log, detection demo, screenshots
```

## Setup and installation

You need:

- **Node.js 22** or newer
- **MongoDB** running locally on the default port (or a MongoDB Atlas connection string)
- Optional: **Docker**, only for the Uptime Kuma demo
- Optional: a **Gemini API key**, only for the AI features (free at https://aistudio.google.com/apikey)

```powershell
git clone https://github.com/SmruthiChandrashekar/incident-tracker.git
cd incident-tracker
```

**1. Server**

```powershell
cd server
npm install
Copy-Item .env.example .env
```

(On macOS or Linux: `cp .env.example .env`.)

Open `server/.env` and set `JWT_SECRET` to a long random string. This prints one:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

The other values work as they are for local use. To turn on the AI features, put your key after
`GEMINI_API_KEY=`. Without it, the app works and the AI buttons are hidden.

Load the demo data (5 people, 5 services and 11 incidents in every status and severity):

```powershell
npm run seed
```

It only runs on an empty database. `npm run seed -- --reset` deletes everything first.

**2. Client**

```powershell
cd ../client
npm install
```

## Running the application

Start the API (terminal 1):

```powershell
cd server
npm run dev
```

Start the web app (terminal 2):

```powershell
cd client
npm run dev
```

Open http://localhost:5173 and log in with the demo account **asha@example.com** and password
**demo-password-1** (every `@example.com` demo user has the same password), or register a new
account.

The API runs on http://localhost:5000 (`GET /api/health` shows whether the database is up).
In development the web app forwards `/api` calls to it, so no CORS setup is needed.

To see automatic detection (chaos service and Uptime Kuma), follow
[docs/detection-demo.md](docs/detection-demo.md).

## Testing

```powershell
cd server
npm test        # 292 tests: API, business rules, detection, AI (with a fake Gemini)
npm run lint

cd ../client
npm test        # 8 tests for the date and duration helpers
npm run lint
npm run build
```

The server tests run against an in-memory MongoDB, so they need no database and never touch your
data. They cover every route, the error cases (bad input, wrong login, missing token, conflicts,
not found), the status rules, two people changing one incident at the same time, the health-check
decisions, duplicate alerts arriving together, and bad AI answers. The AI tests never call Gemini.

Some tests were checked by breaking the code on purpose and confirming they fail. For example,
removing the alert queue makes the "duplicate alerts" test open 3 incidents instead of 1.

## Screenshots

| | |
|---|---|
| **Incidents list** ![Incidents](docs/screenshots/incidents.png) | **Working an incident** ![Incident detail](docs/screenshots/incident-detail.png) |
| **Opened automatically by the health checker** ![Auto-detected incident](docs/screenshots/auto-detected-incident.png) | **Services and their owners** ![Services](docs/screenshots/services.png) |
| **AI: suggest severity and service** ![AI triage](docs/screenshots/ai-triage.png) | **AI: catch me up** ![AI summary](docs/screenshots/ai-catch-me-up.png) |

## AI development experience: how I used Code0

I built this project with the **Code0 VS Code extension** alongside me, and I gave it a
**different kind of job in each phase** so I could learn what each part of it is good at:
planning and building, writing tests, hunting bugs, reviewing security, reviewing pull requests,
explaining code and drawing the architecture.

My rule throughout: **Code0 proposes, I verify.** I read every change, ran the tests and checked
the behaviour myself. Several times I disagreed with it or found problems it missed, and those are
noted below. Full notes for each activity are in [docs/code0-log.md](docs/code0-log.md).

### Five tasks where Code0 helped

**1. Planning and building the server foundation (Planned mode, Phase 1)**
I asked Code0 to implement Phase 1 from my plan. It read the design docs and proposed a 4-task
plan, listing every command it would run, before touching any file. Before approving, I asked for
two changes: a 404 message naming the real request, and a test for malformed JSON. After reviewing
its code I asked for three more fixes (log bad requests too, never send two responses, wait for
open requests on shutdown). *Verified:* tests, lint, and starting the server against MongoDB.
I also noticed its own check ran `npm test` from the wrong folder and reported false failures.

![Code0 Planned mode, Phase 1](docs/screenshots/phase1-code0-plan.png)

**2. Writing the login and account tests (Test Writer, Phase 2)**
I listed the cases I wanted. Code0 wrote 28 tests and added edge cases I hadn't thought of: exact
password length limits, an email differing only in capital letters, a token signed with a
different secret, and checking the stored password is really hashed. *Verified:* all 31 tests
pass, and every case I asked for has a test. I also asked Code0 to explain `auth.js` line by line,
to make sure I understood the code the tests were protecting.

![Code0 Test Writer](docs/screenshots/phase2-code0-tests.png)

**3. Finding and fixing a race condition (Planned mode + Bug Hunter, Phase 5)**
Code0 built the status-change and notes routes in Planned mode. While testing them by hand
(12 cases) I tried two people changing the same incident at the same moment and found a real bug:
both requests succeeded and the incident ended up "identified" but with a resolved date. I gave the
diagnosis to the Bug Hunter agent, which added optimistic concurrency and a clear `409` error.
*Verified:* I reran the race 5 times; one change wins, the other gets a "reload and try again"
message, and the data is always consistent. Code0 also committed on its own with a vague message
although I'd asked it not to, so I squashed its commits into one clear one.

![Code0 Bug Hunter](docs/screenshots/phase5-code0-bughunter.png)

**4. Security review of login and sessions (Security Reviewer, Phase 6)**
It found six issues. I didn't take them on trust: I confirmed tokens really appeared in the request
logs, and measured the login timing leak it mentioned (5 ms for an unknown email against 125 ms for
a wrong password). I fixed four (rate limiting, log redaction, equal login timing, pinning the JWT
algorithm) and documented the other two as known trade-offs. *Verified:* tokens now show as
`[Redacted]`, the 11th failed login gets `429`, both failures take about 120 ms.

**5. Checking how the app handles bad AI output (Normal mode, Phase 9)**
I asked: *"What happens when the AI returns invalid output, like a wrong severity or text that isn't
JSON? Is every case handled?"* Code0 traced every case to a safe "no suggestion" and found five
gaps. I checked each one in the code: an answer of only spaces passed the length check, a service
name with extra spaces didn't match, bad JSON was logged with a misleading message, and two
features were less tested. I fixed three gaps, added 8 tests, and confirmed the new tests fail
without the fix. I kept one behaviour it flagged (a single bad field discards the whole answer)
on purpose, because half a suggestion is worse than none.

![Code0 answer about invalid AI output](docs/screenshots/phase9-code0-invalid-output.png)

### Other ways I used Code0

| Phase | Code0 feature | What it did |
|---|---|---|
| 3 and 4 | Test Writer | Tests for services and incidents (create, list, filters, edits) |
| 6 | Graph view | Drew the module diagram used in the Architecture section |
| 7 | Test Writer, then PR Reviewer | Tests for the dashboard API; reviewed PR #7 and found 8 issues, including the incident page showing the previous incident while the next one loads. I verified and fixed all 8. |
| 8 | Auto mode | Built `chaos-service/` from the design doc on its own. I reviewed it and used it to test detection end to end. |

### What I learned

- Code0 is fastest when I give it the rules and the file to follow (my design doc and an existing
  service), and weakest when a task needs judgement about trade-offs.
- Its reviews were most useful when I asked for **severity, how it could be exploited, and a fix**
  for each finding; I could then verify each claim instead of trusting a summary.
- It doesn't always follow process instructions (it committed when told not to, and stopped halfway
  once), so I kept git and the final check in my own hands.

## Known limitations and future work

The main ones (the full list with reasons is in [docs/design.md](docs/design.md), section 14):

- No real-time updates; incident pages refresh every 15 seconds.
- One shared team workspace with no roles or permissions.
- The health checker runs inside the API process, so running two servers would check twice.
- The JWT is kept in `localStorage`, and logging out doesn't revoke a copied token.
- When someone uses an AI button, that incident's text is sent to Google.

Future work: teams and roles, Slack and email notifications, on-call schedules, WebSocket updates,
and deployment (Render + MongoDB Atlas).
