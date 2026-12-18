import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Service } from '../src/models/Service.js';
import { Incident } from '../src/models/Incident.js';
import { Counter } from '../src/models/Counter.js';

let token; // Riya's: she is logged in for every request
let riya; // owns the service
let arjun; // a second person to assign to
let service;

function auth(req) {
  return req.set('Authorization', `Bearer ${token}`);
}

async function registerUser(name, email) {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name, email, password: 'correct-horse-1' });
  return res.body;
}

function createIncident(body = {}) {
  return auth(request(app).post('/api/incidents')).send({
    title: 'Checkout is failing',
    service: service._id,
    severity: 'SEV3',
    ...body,
  });
}

function listIncidents(query = {}) {
  return auth(request(app).get('/api/incidents')).query(query);
}

function patchIncident(id, body) {
  return auth(request(app).patch(`/api/incidents/${id}`)).send(body);
}

function detailPaths(res) {
  return res.body.error.details.map((d) => d.path);
}

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Service.deleteMany({}),
    Incident.deleteMany({}),
    Counter.deleteMany({}),
  ]);

  const riyaRes = await registerUser('Riya Sharma', 'riya@example.com');
  token = riyaRes.token;
  riya = riyaRes.user;
  arjun = (await registerUser('Arjun Rao', 'arjun@example.com')).user;

  const serviceRes = await auth(request(app).post('/api/services')).send({
    name: 'Payments API',
    owner: riya._id,
  });
  service = serviceRes.body;
});

describe('authentication', () => {
  const someId = new mongoose.Types.ObjectId().toString();

  it.each([
    ['get', '/api/incidents'],
    ['post', '/api/incidents'],
    ['get', `/api/incidents/${someId}`],
    ['patch', `/api/incidents/${someId}`],
  ])('%s %s returns 401 without a token', async (method, url) => {
    const res = await request(app)[method](url);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});

describe('POST /api/incidents', () => {
  it('creates an open, manual incident with a "created" timeline entry', async () => {
    const res = await createIncident({ description: 'Card payments time out' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      number: 1,
      title: 'Checkout is failing',
      description: 'Card payments time out',
      severity: 'SEV3',
      status: 'open',
      source: 'manual',
      service: { _id: service._id, name: 'Payments API' },
      reportedBy: { _id: riya._id, name: 'Riya Sharma' },
    });
    expect(res.body.timeline).toHaveLength(1);
    expect(res.body.timeline[0]).toMatchObject({
      type: 'created',
      message: 'Reported as SEV3, assigned to Riya Sharma',
      author: { _id: riya._id, name: 'Riya Sharma' },
    });
    expect(res.body).not.toHaveProperty('__v');
  });

  it('numbers incidents 1, 2, 3', async () => {
    const numbers = [];
    for (let i = 0; i < 3; i++) {
      const res = await createIncident();
      numbers.push(res.body.number);
    }

    expect(numbers).toEqual([1, 2, 3]);
  });

  it('never gives two incidents the same number when created at the same moment', async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => createIncident()));

    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(results.map((r) => r.body.number).sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('assigns the service owner when no assignee is sent', async () => {
    const res = await createIncident();

    expect(res.body.assignee).toMatchObject({ _id: riya._id, name: 'Riya Sharma' });
  });

  it('assigns the person sent as assignee', async () => {
    const res = await createIncident({ assignee: arjun._id });

    expect(res.status).toBe(201);
    expect(res.body.assignee).toMatchObject({ _id: arjun._id, name: 'Arjun Rao' });
    expect(res.body.timeline[0].message).toBe('Reported as SEV3, assigned to Arjun Rao');
  });

  it('leaves the incident unassigned for assignee: null', async () => {
    const res = await createIncident({ assignee: null });

    expect(res.status).toBe(201);
    expect(res.body.assignee).toBeNull();
    expect(res.body.timeline[0].message).toBe('Reported as SEV3, unassigned');
  });

  it('returns 422 for a SEV1 with assignee: null, and creates nothing', async () => {
    const res = await createIncident({ severity: 'SEV1', assignee: null });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('RULE_VIOLATION');
    expect(res.body.error.message).toBe('A SEV1 incident must have an assignee');
    expect(await Incident.countDocuments()).toBe(0);
  });

  it('creates a SEV1 when the owner is assigned by default', async () => {
    const res = await createIncident({ severity: 'SEV1' });

    expect(res.status).toBe(201);
    expect(res.body.assignee._id).toBe(riya._id);
  });

  it('returns 400 for a service id that matches no service', async () => {
    const res = await createIncident({ service: new mongoose.Types.ObjectId().toString() });

    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ path: 'service', message: 'Service not found' }]);
    expect(await Incident.countDocuments()).toBe(0);
  });

  it('returns 400 when the assignee is a system user', async () => {
    const system = await User.create({
      name: 'System Monitor',
      email: 'system@example.com',
      isSystem: true,
    });

    const res = await createIncident({ assignee: system._id.toString() });

    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ path: 'assignee', message: 'User not found' }]);
  });

  it('returns 400 for an assignee id that matches no user', async () => {
    const res = await createIncident({ assignee: new mongoose.Types.ObjectId().toString() });

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['assignee']);
  });

  it('returns 400 for bad title, service and severity, and uses no number', async () => {
    const res = await createIncident({ title: 'Oops', service: 'abc', severity: 'SEV5' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(detailPaths(res).sort()).toEqual(['service', 'severity', 'title']);

    const next = await createIncident();
    expect(next.body.number).toBe(1);
  });

  it('accepts a 5-character title and rejects 4', async () => {
    expect((await createIncident({ title: 'Down' })).status).toBe(400);
    expect((await createIncident({ title: 'Down!' })).status).toBe(201);
  });
});

describe('GET /api/incidents', () => {
  it('returns an empty first page when there are no incidents', async () => {
    const res = await listIncidents();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], page: 1, limit: 20, total: 0 });
  });

  it('lists newest first, without timelines', async () => {
    await createIncident({ title: 'First incident' });
    await createIncident({ title: 'Second incident' });
    await createIncident({ title: 'Third incident' });

    const res = await listIncidents();

    expect(res.status).toBe(200);
    expect(res.body.items.map((i) => i.number)).toEqual([3, 2, 1]);
    for (const item of res.body.items) {
      expect(item).not.toHaveProperty('timeline');
    }
    expect(res.body.items[0].service).toMatchObject({ name: 'Payments API' });
    expect(res.body.items[0].assignee).toMatchObject({ name: 'Riya Sharma' });
  });

  describe('filters', () => {
    let other;

    beforeEach(async () => {
      const otherService = await auth(request(app).post('/api/services')).send({
        name: 'Search',
        owner: arjun._id,
      });
      other = otherService.body;

      // #1: Payments, SEV1, Riya
      await createIncident({ title: 'Payments down', severity: 'SEV1' });
      // #2: Search, SEV3, Arjun (the owner of Search)
      await createIncident({ title: 'Search is slow', service: other._id });
      // #3: Payments, SEV2, unassigned, status investigating
      const third = await createIncident({
        title: 'Refunds failing',
        severity: 'SEV2',
        assignee: null,
      });
      await Incident.updateOne({ _id: third.body._id }, { status: 'investigating' });
    });

    async function numbersFor(query) {
      const res = await listIncidents(query);
      expect(res.status).toBe(200);
      return res.body.items.map((i) => i.number);
    }

    it('by status', async () => {
      expect(await numbersFor({ status: 'investigating' })).toEqual([3]);
      expect(await numbersFor({ status: 'open' })).toEqual([2, 1]);
    });

    it('by status=unresolved, meaning everything except resolved', async () => {
      await Incident.updateOne({ number: 2 }, { status: 'resolved' });

      expect(await numbersFor({ status: 'unresolved' })).toEqual([3, 1]);
      expect(await numbersFor({ status: 'unresolved', severity: 'SEV1' })).toEqual([1]);
    });

    it('by severity', async () => {
      expect(await numbersFor({ severity: 'SEV1' })).toEqual([1]);
      expect(await numbersFor({ severity: 'SEV4' })).toEqual([]);
    });

    it('by service', async () => {
      expect(await numbersFor({ service: other._id })).toEqual([2]);
      expect(await numbersFor({ service: service._id })).toEqual([3, 1]);
    });

    it('by assignee=me, meaning the logged-in user', async () => {
      expect(await numbersFor({ assignee: 'me' })).toEqual([1]);
    });

    it('by assignee id', async () => {
      expect(await numbersFor({ assignee: arjun._id })).toEqual([2]);
    });

    it('several filters together', async () => {
      expect(await numbersFor({ service: service._id, severity: 'SEV2' })).toEqual([3]);
      expect(await numbersFor({ service: other._id, severity: 'SEV1' })).toEqual([]);
    });

    it('by q, searching the title without caring about capitals', async () => {
      expect(await numbersFor({ q: 'PAYMENTS' })).toEqual([1]);
      expect(await numbersFor({ q: 'fail' })).toEqual([3]);
    });

    it('reports the filtered total, not the overall one', async () => {
      const res = await listIncidents({ service: service._id });

      expect(res.body.total).toBe(2);
    });
  });

  describe('q search with special characters', () => {
    it('matches "." literally, not as "any character"', async () => {
      await createIncident({ title: 'Release v1.2 broke login' });
      await createIncident({ title: 'Release v1x2 broke login' });

      const res = await listIncidents({ q: 'v1.2' });

      expect(res.status).toBe(200);
      expect(res.body.items.map((i) => i.title)).toEqual(['Release v1.2 broke login']);
    });

    it('treats brackets and stars as plain text instead of failing', async () => {
      await createIncident({ title: 'Error (500) on *all* pages' });

      const res = await listIncidents({ q: '(500) on *all' });

      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(1);
    });
  });

  describe('paging', () => {
    beforeEach(async () => {
      for (let i = 0; i < 5; i++) await createIncident();
    });

    it('returns the requested page and limit with the full total', async () => {
      const res = await listIncidents({ page: 2, limit: 2 });

      expect(res.body).toMatchObject({ page: 2, limit: 2, total: 5 });
      expect(res.body.items.map((i) => i.number)).toEqual([3, 2]);
    });

    it('returns a short last page', async () => {
      const res = await listIncidents({ page: 3, limit: 2 });

      expect(res.body.items.map((i) => i.number)).toEqual([1]);
    });

    it('returns an empty page past the end', async () => {
      const res = await listIncidents({ page: 4, limit: 2 });

      expect(res.status).toBe(200);
      expect(res.body.items).toEqual([]);
      expect(res.body.total).toBe(5);
    });

    it('accepts limit 100 and rejects 101', async () => {
      expect((await listIncidents({ limit: 100 })).status).toBe(200);
      expect((await listIncidents({ limit: 101 })).status).toBe(400);
    });
  });

  it.each([
    ['an unknown status', { status: 'closed' }, 'status'],
    ['an unknown severity', { severity: 'SEV5' }, 'severity'],
    ['a service that is not an id', { service: 'abc' }, 'service'],
    ['an assignee that is neither an id nor "me"', { assignee: 'someone' }, 'assignee'],
    ['page 0', { page: 0 }, 'page'],
    ['a page that is not a number', { page: 'two' }, 'page'],
    ['limit 0', { limit: 0 }, 'limit'],
    ['a fractional limit', { limit: 2.5 }, 'limit'],
    ['a search over 100 characters', { q: 'a'.repeat(101) }, 'q'],
  ])('returns 400 for %s', async (_label, query, path) => {
    const res = await listIncidents(query);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(detailPaths(res)).toEqual([path]);
  });
});

describe('GET /api/incidents/:id', () => {
  it('returns the incident in full, with its timeline', async () => {
    const created = await createIncident();

    const res = await auth(request(app).get(`/api/incidents/${created.body._id}`));

    expect(res.status).toBe(200);
    expect(res.body.number).toBe(1);
    expect(res.body.service.name).toBe('Payments API');
    expect(res.body.reportedBy.name).toBe('Riya Sharma');
    expect(res.body.timeline).toHaveLength(1);
  });

  it('returns 404 for a valid id that matches no incident', async () => {
    const id = new mongoose.Types.ObjectId().toString();

    const res = await auth(request(app).get(`/api/incidents/${id}`));

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.message).toBe('Incident not found');
  });

  it('returns 400 for an id that is not a valid ObjectId', async () => {
    const res = await auth(request(app).get('/api/incidents/not-an-id'));

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['id']);
  });
});

describe('PATCH /api/incidents/:id', () => {
  let incident;

  beforeEach(async () => {
    const res = await createIncident({ description: 'Card payments time out' });
    incident = res.body;
  });

  // Timeline entries added after the "created" one.
  function newEntries(res) {
    return res.body.timeline.slice(1);
  }

  it('changes the title and records the old and new value', async () => {
    const res = await patchIncident(incident._id, { title: 'Checkout fails for cards' });

    expect(res.status).toBe(200);
    expect(res.body.title).toBe('Checkout fails for cards');
    expect(newEntries(res)).toEqual([
      expect.objectContaining({
        type: 'edited',
        message: 'Changed the title',
        from: 'Checkout is failing',
        to: 'Checkout fails for cards',
        author: expect.objectContaining({ _id: riya._id, name: 'Riya Sharma' }),
      }),
    ]);
  });

  it('changes the description with one entry', async () => {
    const res = await patchIncident(incident._id, { description: 'Only Visa cards' });

    expect(res.body.description).toBe('Only Visa cards');
    expect(newEntries(res)).toEqual([
      expect.objectContaining({ type: 'edited', message: 'Changed the description' }),
    ]);
  });

  it('changes the severity with a severity_change entry', async () => {
    const res = await patchIncident(incident._id, { severity: 'SEV2' });

    expect(res.body.severity).toBe('SEV2');
    expect(newEntries(res)).toEqual([
      expect.objectContaining({
        type: 'severity_change',
        message: 'Severity changed from SEV3 to SEV2',
        from: 'SEV3',
        to: 'SEV2',
      }),
    ]);
  });

  it('reassigns, then unassigns, with one entry each', async () => {
    const reassigned = await patchIncident(incident._id, { assignee: arjun._id });
    expect(reassigned.body.assignee).toMatchObject({ _id: arjun._id, name: 'Arjun Rao' });
    expect(newEntries(reassigned)).toEqual([
      expect.objectContaining({ type: 'assignment', message: 'Assigned to Arjun Rao' }),
    ]);

    const unassigned = await patchIncident(incident._id, { assignee: null });
    expect(unassigned.body.assignee).toBeNull();
    expect(newEntries(unassigned).map((e) => e.message)).toEqual([
      'Assigned to Arjun Rao',
      'Unassigned',
    ]);
  });

  it('adds one entry per field when several change at once', async () => {
    const res = await patchIncident(incident._id, {
      title: 'Checkout fails for cards',
      severity: 'SEV2',
      assignee: arjun._id,
    });

    expect(res.status).toBe(200);
    expect(newEntries(res).map((e) => e.type)).toEqual(['edited', 'severity_change', 'assignment']);
  });

  it('adds no entries when every value sent is the same as now', async () => {
    const res = await patchIncident(incident._id, {
      title: 'Checkout is failing',
      description: 'Card payments time out',
      severity: 'SEV3',
      assignee: riya._id,
    });

    expect(res.status).toBe(200);
    expect(res.body.timeline).toHaveLength(1);
    const stored = await Incident.findById(incident._id);
    expect(stored.updatedAt.toISOString()).toBe(incident.updatedAt);
  });

  it('ignores a title that only differs by surrounding spaces', async () => {
    const res = await patchIncident(incident._id, { title: '  Checkout is failing  ' });

    expect(res.body.timeline).toHaveLength(1);
  });

  it('only records the fields that really changed', async () => {
    const res = await patchIncident(incident._id, {
      title: 'Checkout is failing',
      severity: 'SEV4',
    });

    expect(newEntries(res).map((e) => e.type)).toEqual(['severity_change']);
  });

  it('returns 422 when raising an unassigned incident to SEV1, and changes nothing', async () => {
    const unassigned = (await createIncident({ assignee: null })).body;

    const res = await patchIncident(unassigned._id, { severity: 'SEV1' });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('RULE_VIOLATION');
    expect(res.body.error.message).toBe('A SEV1 incident must have an assignee');
    const stored = await Incident.findById(unassigned._id);
    expect(stored.severity).toBe('SEV3');
    expect(stored.timeline).toHaveLength(1);
  });

  it('allows raising to SEV1 and assigning someone in the same request', async () => {
    const unassigned = (await createIncident({ assignee: null })).body;

    const res = await patchIncident(unassigned._id, { severity: 'SEV1', assignee: arjun._id });

    expect(res.status).toBe(200);
    expect(res.body.severity).toBe('SEV1');
  });

  it('returns 422 when unassigning a SEV1, and keeps the assignee', async () => {
    const sev1 = (await createIncident({ severity: 'SEV1' })).body;

    const res = await patchIncident(sev1._id, { assignee: null });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('RULE_VIOLATION');
    const stored = await Incident.findById(sev1._id);
    expect(stored.assignee.toString()).toBe(riya._id);
  });

  it('allows unassigning a SEV1 when it is lowered in the same request', async () => {
    const sev1 = (await createIncident({ severity: 'SEV1' })).body;

    const res = await patchIncident(sev1._id, { severity: 'SEV2', assignee: null });

    expect(res.status).toBe(200);
    expect(res.body.assignee).toBeNull();
  });

  it('returns 422 for a resolved incident, and changes nothing', async () => {
    await Incident.updateOne({ _id: incident._id }, { status: 'resolved' });

    const res = await patchIncident(incident._id, { title: 'Trying to edit it' });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('RULE_VIOLATION');
    expect(res.body.error.message).toBe(
      'Resolved incidents are read-only. Reopen it to make changes.',
    );
    const stored = await Incident.findById(incident._id);
    expect(stored.title).toBe('Checkout is failing');
  });

  it('returns 400 when assigning a system user', async () => {
    const system = await User.create({
      name: 'System Monitor',
      email: 'system@example.com',
      isSystem: true,
    });

    const res = await patchIncident(incident._id, { assignee: system._id.toString() });

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['assignee']);
  });

  it('returns 400 "Nothing to update" for an empty body', async () => {
    const res = await patchIncident(incident._id, {});

    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.message)).toContain('Nothing to update');
  });

  it('ignores fields PATCH does not handle, such as status', async () => {
    const res = await patchIncident(incident._id, { status: 'resolved', severity: 'SEV2' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('open');
  });

  it('returns 400 for a bad id and 404 for an unknown one', async () => {
    expect((await patchIncident('not-an-id', { severity: 'SEV2' })).status).toBe(400);

    const unknown = await patchIncident(new mongoose.Types.ObjectId().toString(), {
      severity: 'SEV2',
    });
    expect(unknown.status).toBe(404);
  });
});

describe('deleting a service that has incidents', () => {
  function deleteService() {
    return auth(request(app).delete(`/api/services/${service._id}`));
  }

  it('returns 409 while the service has an open incident', async () => {
    await createIncident();

    const res = await deleteService();

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect(res.body.error.message).toBe(
      'This service has 1 unresolved incident(s). Resolve them before deleting it.',
    );
    expect(await Service.exists({ _id: service._id })).toBeTruthy();
  });

  it('allows the delete once every incident is resolved', async () => {
    const created = await createIncident();
    await Incident.updateOne({ _id: created.body._id }, { status: 'resolved' });

    const res = await deleteService();

    expect(res.status).toBe(204);
  });
});
