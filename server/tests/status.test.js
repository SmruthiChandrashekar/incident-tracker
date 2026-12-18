import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Service } from '../src/models/Service.js';
import { Incident } from '../src/models/Incident.js';
import { Counter } from '../src/models/Counter.js';
import { STATUSES, STATUS_TRANSITIONS } from '../src/constants/incident.js';

let token; // Riya's: she is logged in for every request
let riya;
let service;
let incident; // a fresh open incident for every test

const ROOT_CAUSE = 'Expired TLS certificate on the gateway';
const RESOLUTION = 'Renewed the certificate and restarted the gateway';

function auth(req) {
  return req.set('Authorization', `Bearer ${token}`);
}

function changeStatus(id, body) {
  return auth(request(app).post(`/api/incidents/${id}/status`)).send(body);
}

function addNote(id, body) {
  return auth(request(app).post(`/api/incidents/${id}/notes`)).send(body);
}

function resolve(id, body = {}) {
  return changeStatus(id, {
    status: 'resolved',
    rootCause: ROOT_CAUSE,
    resolution: RESOLUTION,
    ...body,
  });
}

// Puts the incident straight into a status, without going through the API.
async function setStatus(id, status) {
  const update = { status };
  if (status === 'resolved') {
    Object.assign(update, {
      resolvedAt: new Date(),
      rootCause: ROOT_CAUSE,
      resolution: RESOLUTION,
    });
  }
  await Incident.updateOne({ _id: id }, update);
}

function lastEntry(res) {
  return res.body.timeline.at(-1);
}

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Service.deleteMany({}),
    Incident.deleteMany({}),
    Counter.deleteMany({}),
  ]);

  const riyaRes = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Riya Sharma', email: 'riya@example.com', password: 'correct-horse-1' });
  token = riyaRes.body.token;
  riya = riyaRes.body.user;

  const serviceRes = await auth(request(app).post('/api/services')).send({
    name: 'Payments API',
    owner: riya._id,
  });
  service = serviceRes.body;

  const incidentRes = await auth(request(app).post('/api/incidents')).send({
    title: 'Checkout is failing',
    service: service._id,
    severity: 'SEV3',
  });
  incident = incidentRes.body;
});

describe('POST /api/incidents/:id/status', () => {
  describe('transition table', () => {
    const allowed = [];
    const forbidden = [];
    for (const from of STATUSES) {
      for (const to of STATUSES) {
        (STATUS_TRANSITIONS[from].includes(to) ? allowed : forbidden).push([from, to]);
      }
    }

    it('has the moves the rules describe', () => {
      expect(allowed).toEqual([
        ['open', 'investigating'],
        ['investigating', 'identified'],
        ['investigating', 'monitoring'],
        ['investigating', 'resolved'],
        ['identified', 'investigating'],
        ['identified', 'monitoring'],
        ['identified', 'resolved'],
        ['monitoring', 'investigating'],
        ['monitoring', 'resolved'],
        ['resolved', 'investigating'],
      ]);
      expect(forbidden).toContainEqual(['open', 'resolved']);
      for (const status of STATUSES) {
        expect(forbidden).toContainEqual([status, status]);
      }
    });

    it.each(allowed)('allows %s -> %s', async (from, to) => {
      await setStatus(incident._id, from);

      const res =
        to === 'resolved'
          ? await resolve(incident._id)
          : await changeStatus(incident._id, { status: to });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe(to);
      expect(lastEntry(res)).toMatchObject({
        from,
        to,
        author: expect.objectContaining({ _id: riya._id, name: 'Riya Sharma' }),
      });
      expect((await Incident.findById(incident._id)).status).toBe(to);
    });

    it.each(forbidden)('returns 422 for %s -> %s and changes nothing', async (from, to) => {
      await setStatus(incident._id, from);

      // rootCause and resolution are sent so a forbidden move to resolved fails on the
      // transition rule, not on missing text.
      const res = await changeStatus(incident._id, {
        status: to,
        rootCause: ROOT_CAUSE,
        resolution: RESOLUTION,
      });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('RULE_VIOLATION');
      expect(res.body.error.message).toBe(`Cannot move an incident from ${from} to ${to}`);
      const stored = await Incident.findById(incident._id);
      expect(stored.status).toBe(from);
      expect(stored.timeline).toHaveLength(1);
    });
  });

  it('writes a status_change entry for an ordinary move', async () => {
    const res = await changeStatus(incident._id, { status: 'investigating' });

    expect(res.body.timeline).toHaveLength(2);
    expect(lastEntry(res)).toMatchObject({
      type: 'status_change',
      message: 'Status changed from open to investigating',
      from: 'open',
      to: 'investigating',
    });
  });

  it.each([
    ['an unknown status', { status: 'closed' }],
    ['a missing status', {}],
    ['a status that is not text', { status: 3 }],
  ])('returns 400 for %s', async (_label, body) => {
    const res = await changeStatus(incident._id, body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.path)).toEqual(['status']);
  });

  it('returns 404 for an unknown incident', async () => {
    const res = await changeStatus(new mongoose.Types.ObjectId().toString(), {
      status: 'investigating',
    });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.message).toBe('Incident not found');
  });

  it('adds a note sent with the change to the entry', async () => {
    const res = await changeStatus(incident._id, {
      status: 'investigating',
      note: 'Looking at the gateway logs',
    });

    expect(res.status).toBe(200);
    expect(lastEntry(res).message).toBe(
      'Status changed from open to investigating. Note: Looking at the gateway logs',
    );
  });

  describe('resolving', () => {
    beforeEach(async () => {
      await setStatus(incident._id, 'monitoring');
    });

    it('sets resolvedAt, stores the text and adds a "resolved" entry', async () => {
      const before = Date.now();

      const res = await resolve(incident._id);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        status: 'resolved',
        rootCause: ROOT_CAUSE,
        resolution: RESOLUTION,
      });
      expect(new Date(res.body.resolvedAt).getTime()).toBeGreaterThanOrEqual(before);
      expect(lastEntry(res)).toMatchObject({
        type: 'resolved',
        message: 'Resolved (was monitoring)',
        from: 'monitoring',
        to: 'resolved',
      });
    });

    it('adds a note sent with the resolve to the entry', async () => {
      const res = await resolve(incident._id, { note: 'Added an expiry alert' });

      expect(lastEntry(res).message).toBe('Resolved (was monitoring). Note: Added an expiry alert');
    });

    it.each([
      ['without rootCause', { rootCause: undefined }, 'rootCause'],
      ['without resolution', { resolution: undefined }, 'resolution'],
      [
        'without either',
        { rootCause: undefined, resolution: undefined },
        'rootCause and resolution',
      ],
      ['with a 9-character rootCause', { rootCause: 'a'.repeat(9) }, 'rootCause'],
      ['with a 9-character resolution', { resolution: 'a'.repeat(9) }, 'resolution'],
      ['with a rootCause of only spaces', { rootCause: ' '.repeat(20) }, 'rootCause'],
      ['with a resolution of only spaces', { resolution: ' '.repeat(20) }, 'resolution'],
      ['with a short rootCause padded by spaces', { rootCause: '   9 chars   ' }, 'rootCause'],
    ])('returns 422 %s, and changes nothing', async (_label, body, missing) => {
      const res = await resolve(incident._id, body);

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('RULE_VIOLATION');
      expect(res.body.error.message).toBe(
        `Resolving needs ${missing} (at least 10 characters each)`,
      );
      const stored = await Incident.findById(incident._id);
      expect(stored.status).toBe('monitoring');
      expect(stored.resolvedAt).toBeUndefined();
      expect(stored.timeline).toHaveLength(1);
    });

    it('accepts exactly 10 characters for each', async () => {
      const res = await resolve(incident._id, {
        rootCause: 'a'.repeat(10),
        resolution: 'b'.repeat(10),
      });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('resolved');
    });
  });

  describe('reopening', () => {
    beforeEach(async () => {
      await setStatus(incident._id, 'investigating');
      await resolve(incident._id);
    });

    it('clears resolvedAt and adds a "reopened" entry', async () => {
      const res = await changeStatus(incident._id, { status: 'investigating' });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('investigating');
      expect(res.body.resolvedAt).toBeUndefined();
      expect(lastEntry(res)).toMatchObject({
        type: 'reopened',
        message: 'Reopened, status set to investigating',
        from: 'resolved',
        to: 'investigating',
      });
      const stored = await Incident.findById(incident._id);
      expect(stored.resolvedAt).toBeUndefined();
      // Kept as history until the next resolve.
      expect(stored.rootCause).toBe(ROOT_CAUSE);
    });

    it('adds a note sent with the reopen to the entry', async () => {
      const res = await changeStatus(incident._id, {
        status: 'investigating',
        note: 'Errors are back',
      });

      expect(lastEntry(res).message).toBe(
        'Reopened, status set to investigating. Note: Errors are back',
      );
    });
  });

  describe('two changes at the same moment', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('lets one succeed and gives the other 409 CONFLICT', async () => {
      await setStatus(incident._id, 'investigating');

      // Hold each request after it has loaded the incident until both have, so both
      // start from the same version and the second save is guaranteed to be stale.
      const originalFindById = Incident.findById.bind(Incident);
      let loaded = 0;
      let releaseBoth;
      const bothLoaded = new Promise((resolveBarrier) => {
        releaseBoth = resolveBarrier;
      });
      vi.spyOn(Incident, 'findById').mockImplementation(async (...args) => {
        const doc = await originalFindById(...args);
        loaded += 1;
        if (loaded === 2) releaseBoth();
        await bothLoaded;
        return doc;
      });

      const results = await Promise.all([
        changeStatus(incident._id, { status: 'identified' }),
        changeStatus(incident._id, { status: 'monitoring' }),
      ]);
      vi.restoreAllMocks();

      const statuses = results.map((r) => r.status).sort();
      expect(statuses).toEqual([200, 409]);

      const winner = results.find((r) => r.status === 200);
      const loser = results.find((r) => r.status === 409);
      expect(loser.body.error.code).toBe('CONFLICT');
      expect(loser.body.error.message).toBe(
        'This incident was changed by someone else. Reload and try again.',
      );

      // Only the winner's change was stored.
      const stored = await Incident.findById(incident._id);
      expect(stored.status).toBe(winner.body.status);
      expect(stored.timeline).toHaveLength(2);
      expect(stored.timeline[1].to).toBe(winner.body.status);
    });
  });
});

describe('POST /api/incidents/:id/notes', () => {
  it('adds a note to an open incident', async () => {
    const res = await addNote(incident._id, { message: 'Customers are reporting it on X' });

    expect(res.status).toBe(200);
    expect(res.body.timeline).toHaveLength(2);
    expect(lastEntry(res)).toMatchObject({
      type: 'note',
      message: 'Customers are reporting it on X',
      author: expect.objectContaining({ _id: riya._id, name: 'Riya Sharma' }),
    });
  });

  it('adds a note to a resolved incident', async () => {
    await setStatus(incident._id, 'resolved');

    const res = await addNote(incident._id, { message: 'Post-mortem is scheduled' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('resolved');
    expect(lastEntry(res)).toMatchObject({ type: 'note', message: 'Post-mortem is scheduled' });
  });

  it('trims the message', async () => {
    const res = await addNote(incident._id, { message: '  Still happening  ' });

    expect(lastEntry(res).message).toBe('Still happening');
  });

  it.each([
    ['an empty message', { message: '' }],
    ['a message of only spaces', { message: '   ' }],
    ['no message', {}],
  ])('returns 400 for %s, and adds nothing', async (_label, body) => {
    const res = await addNote(incident._id, body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.path)).toEqual(['message']);
    expect((await Incident.findById(incident._id)).timeline).toHaveLength(1);
  });

  it('returns 404 for an unknown incident', async () => {
    const res = await addNote(new mongoose.Types.ObjectId().toString(), { message: 'Hello' });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
