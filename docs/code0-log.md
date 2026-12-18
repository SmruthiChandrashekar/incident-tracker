# Code0 Development Log

How I used the Code0 VS Code extension while building this project.
Each entry is written right after the activity. Screenshots are in `docs/screenshots/`.

<!--
Template for each entry:

## N. <short title>

- **Phase:** <phase number and name>
- **Task:** what I needed to do
- **Code0 feature used:** Planned mode / Normal mode / Bug Hunter / Test Writer / Security Reviewer / PR Reviewer / Graph / Functions
- **What I asked:** the prompt (short)
- **How it helped:** what Code0 did
- **What I changed or rejected:** where I disagreed with Code0 and why
- **What I verified myself:** how I checked it was correct (tests, Postman, reading the code)
- **Outcome:** the result
- **Screenshot:** docs/screenshots/<file>.png
-->

## 1. Planning and building the server foundation

- **Phase:** 1 — Foundation
- **Task:** Set up the Express 5 server: config validation, MongoDB connection, logging,
  central error handling, health route, tests and linting.
- **Code0 feature used:** Planned mode
- **What I asked:** Implement Phase 1 from docs/plan.md, keeping the code simple enough to
  explain every line.
- **How it helped:** It read the design docs and produced a 4-task plan before touching any
  files, listing every command it would run.
- **What I changed or rejected:** Before approving, I asked for two changes: the 404 message
  should use the real request instead of a fixed string, and a test for malformed JSON
  (the plan handled that case but didn't test it). After a code review I asked for three
  more fixes: log requests before parsing JSON so bad requests are logged too, don't send a
  second response if one has already started, and wait for open requests before shutting down.
- **What I verified myself:** Ran `npm test` (3 passing), `npm run lint` and Prettier. Started
  the server against my local MongoDB and checked that `/api/health` returned
  `database: "up"`, an unknown route returned the standard 404 error, and a too-short
  `JWT_SECRET` stopped the server with a clear message.
- **Problem I found:** Code0's automatic check ran `npm test` from the repository root instead
  of `server/`, so it reported failures and didn't auto-commit even though the tests passed.
  I confirmed by running the tests myself and asked it to run its commands inside `server/`.
- **Outcome:** A working, tested server foundation.
- **Screenshot:** docs/screenshots/phase1-code0-plan.png

## 2. Writing tests for login and accounts

- **Phase:** 2 — Accounts and login
- **Task:** Test the register, login, "who am I" and user list routes, including the error cases.
- **Code0 feature used:** Test Writer
- **What I asked:** Write `server/tests/auth.test.js` without changing any app code, covering
  registration, duplicate emails, invalid input, login, wrong password, unknown email,
  valid/missing/invalid/expired tokens, and the user list hiding system users.
- **How it helped:** It wrote 28 tests in five groups and also covered cases I hadn't listed:
  the exact password length limits (7 vs 8 and 72 vs 73 characters), an email differing
  only in case counting as a duplicate, a token forged with a different secret, a
  non-"Bearer" Authorization header, and checking the stored password is really hashed.
- **What I verified myself:** Ran `npm test` (all 31 tests pass), `npm run lint` and Prettier,
  and checked every case I asked for has a test.
- **Outcome:** The login system is covered by automated tests that run in a few seconds
  against an in-memory database.
- **Screenshot:** docs/screenshots/phase2-code0-tests.png

## 3. Building status changes and notes

- **Phase:** 5 — Working an incident
- **Task:** Add `POST /incidents/:id/status` (only allowed moves, resolving needs a root cause
  and resolution, reopening) and `POST /incidents/:id/notes`.
- **Code0 feature used:** Planned mode (Code0 wrote the feature, I reviewed it)
- **What I asked:** Read the business rules in `docs/design.md` and follow the existing layers
  (validator → route → controller → service). No tests yet, don't commit.
- **How it helped:** It wrote the transition table, both validators, the service logic, the
  controller and the routes in the project's existing style, with clear error messages such as
  "Cannot move an incident from open to resolved".
- **What I verified myself:** I read every changed line and tested 12 cases by hand: blocked moves,
  resolving with missing or too-short text (including text that is only spaces), reopening clears
  the resolved date, notes on a resolved incident, empty notes rejected. Then I tested two people
  changing the same incident at the same moment, and found a real bug: both requests succeeded
  and the incident ended up "identified" but with a resolved date (see entry 4).
- **Problems:** Code0 stopped halfway the first time; I noticed the routes were missing and told it
  to continue. It also committed on its own with a vague message even though I asked it not to,
  so I squashed its commits into one with a clear message.
- **Outcome:** Status changes and notes work and follow every rule in the design.
- **Screenshot:** docs/screenshots/phase5-code0-plan.png

## 4. Fixing a race condition

- **Phase:** 5 — Working an incident
- **Task:** Stop two simultaneous changes to the same incident from corrupting it.
- **Code0 feature used:** Bug Hunter
- **What I asked:** I described the bug I had found and asked for optimistic concurrency on the
  Incident model, with the resulting error returned as a clear `409 CONFLICT`.
- **How it helped:** It made the two small changes and explained in a comment why they are needed.
- **What I verified myself:** Before the fix, my test reproduced the broken data every time. After
  the fix I ran the same race 5 times: one change wins, the other gets "This incident was changed by
  someone else. Reload and try again.", and the data is always consistent. All 134 existing tests
  still pass. The same fix also protects the edit route from Phase 4, which had the same problem.
- **Outcome:** Two responders can work the same incident during an outage without silently
  overwriting each other.
- **Screenshot:** docs/screenshots/phase5-code0-bughunter.png

## 5. Security review of login and sessions

- **Phase:** 6 — Frontend foundation
- **Task:** Check the login and session handling, frontend and backend, before building more on top of it.
- **Code0 feature used:** Security Reviewer (report only, no changes)
- **What I asked:** Review `client/src/api/client.js`, `client/src/auth/` and the server's auth
  middleware, service, JWT helper and `app.js`; for each problem give the severity, how it could be
  exploited and a fix.
- **How it helped:** It found six issues, ranked them, and also listed what it checked and found
  fine (secret length, bcrypt's 72-byte limit, safe login redirect, error messages that leak nothing).
  The top two: no rate limiting on login, and request logs containing every user's token.
- **What I verified myself:** I didn't take the findings on trust. I sent a request through the
  logger and confirmed the token really was in the log. I also measured the login timing leak it
  mentioned: an unknown email answered in about 5 ms against 125 ms for a wrong password, so anyone
  could tell which emails had accounts. After the fixes: tokens show as `[Redacted]` in the logs, the
  11th failed login from one IP gets `429 Too many attempts`, both login failures take about 120 ms,
  and a token signed with a different algorithm is rejected. All 187 tests still pass.
- **What I decided:** Fixed four findings (rate limiting, log redaction, the timing leak, pinning the
  JWT algorithm). The other two (token in `localStorage`, no server-side logout) are trade-offs for a
  project this size, so I wrote them up under Known limitations in `docs/design.md` instead.
- **Outcome:** Password guessing is slowed down, logs are safe to share, and login no longer reveals
  which emails are registered.
- **Screenshot:** docs/screenshots/phase6-code0-security.png
