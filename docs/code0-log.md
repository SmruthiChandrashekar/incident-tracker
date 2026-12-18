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
