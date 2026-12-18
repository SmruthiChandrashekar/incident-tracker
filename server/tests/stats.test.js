import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Service } from '../src/models/Service.js';
import { Incident } from '../src/models/Incident.js';
import { Counter } from '../src/models/Counter.js';

let token; // Riya's: she is logged in for every request
let riya; // owns both services, so incidents are assigned to her by default
let arjun; // a second person, whose incidents are not "mine"
let payments;
let search;

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function auth(req) {
  return req.set('Authorization', `Bearer ${token}`);
}

function getStats() {
  return auth(request(app).get('/api/stats'));
}

async function registerUser(name, email) {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name, email, password: 'correct-horse-1' });
  return res.body;
}

async function createService(name) {
  const res = await auth(request(app).post('/api/services')).send({ name, owner: riya._id });
  return res.body;
}

async function createIncident(body = {}) {
  const res = await auth(request(app).post('/api/incidents')).send({
    title: 'Checkout is failing',
    service: payments._id,
    severity: 'SEV3',
    ...body,
  });
  expect(res.status).toBe(201);
  return res.body;
}

// Changes fields the API does not let us set (status, startedAt, resolvedAt) directly.
function setFields(id, fields) {
  return Incident.updateOne({ _id: id }, fields);
}

function markResolved(id, resolvedAt = new Date()) {
  return setFields(id, {
    status: 'resolved',
    resolvedAt,
    rootCause: 'Expired TLS certificate on the gateway',
    resolution: 'Renewed the certificate and restarted the gateway',
  });
}

function startOfThisMonth() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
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

  payments = await createService('Payments API');
  search = await createService('Search');
});

describe('GET /api/stats', () => {
  it('returns 401 without a token', async () => {
    const res = await request(app).get('/api/stats');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 401 with a bad token', async () => {
    const res = await request(app).get('/api/stats').set('Authorization', 'Bearer not-a-token');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns zeros and nulls when there are no incidents', async () => {
    const res = await getStats();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      openBySeverity: { SEV1: 0, SEV2: 0, SEV3: 0, SEV4: 0 },
      myOpen: { items: [], total: 0 },
      oldestUnresolved: null,
      timeToResolve: { averageMs: null, resolvedCount: 0 },
      topServiceThisMonth: null,
    });
  });

  describe('openBySeverity', () => {
    it('counts only unresolved incidents, with 0 for severities that have none', async () => {
      await createIncident({ severity: 'SEV1' });
      await createIncident({ severity: 'SEV3' });
      const investigating = await createIncident({ severity: 'SEV3' });
      await setFields(investigating._id, { status: 'investigating' });
      const resolvedSev3 = await createIncident({ severity: 'SEV3' });
      await markResolved(resolvedSev3._id);
      const resolvedSev2 = await createIncident({ severity: 'SEV2' });
      await markResolved(resolvedSev2._id);

      const res = await getStats();

      expect(res.body.openBySeverity).toEqual({ SEV1: 1, SEV2: 0, SEV3: 2, SEV4: 0 });
    });
  });

  describe('myOpen', () => {
    it('lists only my unresolved incidents', async () => {
      const mine = await createIncident({ title: 'Mine and open' });
      const myResolved = await createIncident({ title: 'Mine but resolved' });
      await markResolved(myResolved._id);
      await createIncident({ title: 'Assigned to Arjun', assignee: arjun._id });
      await createIncident({ title: 'Nobody has this', assignee: null });

      const res = await getStats();

      expect(res.body.myOpen.total).toBe(1);
      expect(res.body.myOpen.items).toHaveLength(1);
      expect(res.body.myOpen.items[0]).toMatchObject({
        _id: mine._id,
        number: mine.number,
        title: 'Mine and open',
        severity: 'SEV3',
        status: 'open',
        service: { _id: payments._id, name: 'Payments API' },
      });
    });

    it('puts the worst severity first, newest first within a severity', async () => {
      const sev4 = await createIncident({ severity: 'SEV4' });
      const olderSev2 = await createIncident({ severity: 'SEV2' });
      const sev1 = await createIncident({ severity: 'SEV1' });
      const newerSev2 = await createIncident({ severity: 'SEV2' });

      const res = await getStats();

      expect(res.body.myOpen.items.map((i) => i.number)).toEqual([
        sev1.number,
        newerSev2.number,
        olderSev2.number,
        sev4.number,
      ]);
    });

    it('returns at most 5 items but the full total', async () => {
      const severities = ['SEV4', 'SEV3', 'SEV4', 'SEV2', 'SEV3', 'SEV1', 'SEV4'];
      for (const severity of severities) await createIncident({ severity });

      const res = await getStats();

      expect(res.body.myOpen.total).toBe(7);
      expect(res.body.myOpen.items).toHaveLength(5);
      // The two left out are SEV4s: the least severe.
      expect(res.body.myOpen.items.map((i) => i.severity)).toEqual([
        'SEV1',
        'SEV2',
        'SEV3',
        'SEV3',
        'SEV4',
      ]);
    });

    it('returns all 5 when I have exactly 5', async () => {
      for (let i = 0; i < 5; i += 1) await createIncident();

      const res = await getStats();

      expect(res.body.myOpen.total).toBe(5);
      expect(res.body.myOpen.items).toHaveLength(5);
    });
  });

  describe('oldestUnresolved', () => {
    it('is the unresolved incident with the earliest startedAt', async () => {
      const now = Date.now();
      const recent = await createIncident({ title: 'Started an hour ago' });
      await setFields(recent._id, { startedAt: new Date(now - HOUR) });
      // Created after "recent" but started earlier, so creation order can't give the answer.
      const oldest = await createIncident({ title: 'Started three days ago' });
      await setFields(oldest._id, { startedAt: new Date(now - 3 * DAY), status: 'monitoring' });
      const middle = await createIncident({ title: 'Started yesterday' });
      await setFields(middle._id, { startedAt: new Date(now - DAY) });

      const res = await getStats();

      expect(res.body.oldestUnresolved).toMatchObject({
        _id: oldest._id,
        title: 'Started three days ago',
        status: 'monitoring',
        startedAt: new Date(now - 3 * DAY).toISOString(),
        service: { _id: payments._id, name: 'Payments API' },
      });
    });

    it('ignores resolved incidents, even older ones', async () => {
      const now = Date.now();
      const resolved = await createIncident({ title: 'Old and resolved' });
      await setFields(resolved._id, { startedAt: new Date(now - 10 * DAY) });
      await markResolved(resolved._id);
      const open = await createIncident({ title: 'Newer and still open' });

      const res = await getStats();

      expect(res.body.oldestUnresolved._id).toBe(open._id);
    });

    it('is null when every incident is resolved', async () => {
      const resolved = await createIncident();
      await markResolved(resolved._id);

      const res = await getStats();

      expect(res.body.oldestUnresolved).toBeNull();
    });
  });

  describe('timeToResolve', () => {
    // Puts in an incident resolved `daysAgo` days ago that took `hours` hours to resolve.
    async function resolvedIncident(daysAgo, hours) {
      const incident = await createIncident();
      const resolvedAt = new Date(Date.now() - daysAgo * DAY);
      await markResolved(incident._id, resolvedAt);
      await setFields(incident._id, { startedAt: new Date(resolvedAt.getTime() - hours * HOUR) });
      return incident;
    }

    it('averages resolvedAt - startedAt over incidents resolved in the last 30 days', async () => {
      await resolvedIncident(1, 2);
      await resolvedIncident(10, 4);
      await resolvedIncident(29, 6);

      const res = await getStats();

      expect(res.body.timeToResolve).toEqual({ averageMs: 4 * HOUR, resolvedCount: 3 });
    });

    it('leaves out incidents resolved more than 30 days ago', async () => {
      await resolvedIncident(1, 2);
      await resolvedIncident(31, 100);
      await resolvedIncident(90, 500);

      const res = await getStats();

      expect(res.body.timeToResolve).toEqual({ averageMs: 2 * HOUR, resolvedCount: 1 });
    });

    it('leaves out unresolved incidents', async () => {
      await resolvedIncident(1, 3);
      const open = await createIncident();
      await setFields(open._id, { startedAt: new Date(Date.now() - 20 * DAY) });

      const res = await getStats();

      expect(res.body.timeToResolve).toEqual({ averageMs: 3 * HOUR, resolvedCount: 1 });
    });

    it('is null with a count of 0 when nothing was resolved in the last 30 days', async () => {
      await resolvedIncident(45, 2);

      const res = await getStats();

      expect(res.body.timeToResolve).toEqual({ averageMs: null, resolvedCount: 0 });
    });

    it('rounds the average to whole milliseconds', async () => {
      // 1 ms and 2 ms average to 1.5 ms.
      const a = await createIncident();
      const b = await createIncident();
      const resolvedAt = new Date(Date.now() - DAY);
      await markResolved(a._id, resolvedAt);
      await markResolved(b._id, resolvedAt);
      await setFields(a._id, { startedAt: new Date(resolvedAt.getTime() - 1) });
      await setFields(b._id, { startedAt: new Date(resolvedAt.getTime() - 2) });

      const res = await getStats();

      expect(res.body.timeToResolve).toEqual({ averageMs: 2, resolvedCount: 2 });
    });
  });

  describe('topServiceThisMonth', () => {
    it('is the service with the most incidents started this month', async () => {
      await createIncident({ service: payments._id });
      await createIncident({ service: search._id });
      await createIncident({ service: search._id });

      const res = await getStats();

      expect(res.body.topServiceThisMonth).toEqual({
        service: { _id: search._id, name: 'Search' },
        count: 2,
      });
    });

    it('counts resolved incidents too, as long as they started this month', async () => {
      const resolved = await createIncident({ service: payments._id });
      await markResolved(resolved._id);
      await createIncident({ service: payments._id });
      await createIncident({ service: search._id });

      const res = await getStats();

      expect(res.body.topServiceThisMonth).toEqual({
        service: { _id: payments._id, name: 'Payments API' },
        count: 2,
      });
    });

    it('ignores incidents that started before this month', async () => {
      const lastMonth = new Date(startOfThisMonth().getTime() - HOUR);
      for (let i = 0; i < 3; i += 1) {
        const old = await createIncident({ service: payments._id });
        await setFields(old._id, { startedAt: lastMonth });
      }
      await createIncident({ service: search._id });

      const res = await getStats();

      expect(res.body.topServiceThisMonth).toEqual({
        service: { _id: search._id, name: 'Search' },
        count: 1,
      });
    });

    it('counts an incident started at the first moment of this month', async () => {
      const first = await createIncident({ service: payments._id });
      await setFields(first._id, { startedAt: startOfThisMonth() });

      const res = await getStats();

      expect(res.body.topServiceThisMonth).toEqual({
        service: { _id: payments._id, name: 'Payments API' },
        count: 1,
      });
    });

    it('is null when every incident started before this month', async () => {
      const old = await createIncident();
      await setFields(old._id, { startedAt: new Date(startOfThisMonth().getTime() - DAY) });

      const res = await getStats();

      expect(res.body.topServiceThisMonth).toBeNull();
    });

    it('breaks a tie by service name', async () => {
      await createIncident({ service: search._id });
      await createIncident({ service: payments._id });

      const res = await getStats();

      // "Payments API" sorts before "Search".
      expect(res.body.topServiceThisMonth.service.name).toBe('Payments API');
    });
  });
});
