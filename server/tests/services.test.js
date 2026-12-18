import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Service } from '../src/models/Service.js';

let token;
let owner;

function auth(req) {
  return req.set('Authorization', `Bearer ${token}`);
}

function createService(body) {
  return auth(request(app).post('/api/services')).send({ owner: owner._id, ...body });
}

function incidents() {
  return mongoose.connection.collection('incidents');
}

function detailPaths(res) {
  return res.body.error.details.map((d) => d.path);
}

beforeEach(async () => {
  await User.deleteMany({});
  await Service.deleteMany({});
  // Not a model yet (phase 4), but deleteService reads it, so keep tests independent.
  await incidents().deleteMany({});

  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Riya Sharma', email: 'riya@example.com', password: 'correct-horse-1' });
  token = res.body.token;
  owner = res.body.user;
});

describe('authentication', () => {
  const someId = new mongoose.Types.ObjectId().toString();
  const routes = [
    ['get', '/api/services'],
    ['post', '/api/services'],
    ['get', `/api/services/${someId}`],
    ['patch', `/api/services/${someId}`],
    ['delete', `/api/services/${someId}`],
  ];

  it.each(routes)('%s %s returns 401 without a token', async (method, url) => {
    const res = await request(app)[method](url);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});

describe('POST /api/services', () => {
  it('creates the service and returns the owner populated with name and email', async () => {
    const res = await createService({
      name: 'Payments API',
      description: 'Takes the money',
      healthCheckUrl: 'https://payments.example.com/health',
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: 'Payments API',
      description: 'Takes the money',
      healthCheckUrl: 'https://payments.example.com/health',
      owner: { _id: owner._id, name: 'Riya Sharma', email: 'riya@example.com' },
      health: { status: 'unknown' },
    });
    expect(res.body.owner).not.toHaveProperty('passwordHash');
    expect(res.body).not.toHaveProperty('__v');
  });

  it('trims the name', async () => {
    const res = await createService({ name: '  Payments API  ' });

    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Payments API');
  });

  it('returns 409 for a name that is already taken', async () => {
    await createService({ name: 'Payments API' });

    const res = await createService({ name: 'Payments API' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect(detailPaths(res)).toEqual(['name']);
    expect(await Service.countDocuments()).toBe(1);
  });

  it('returns 409 when the name differs only in capitals', async () => {
    await createService({ name: 'Payments API' });

    const res = await createService({ name: 'PAYMENTS api' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it.each([
    ['not a url', 'not-a-url'],
    ['an ftp URL', 'ftp://payments.example.com/health'],
    ['a javascript: URL', 'javascript:alert(1)'],
  ])('returns 400 for a health URL that is %s', async (_label, healthCheckUrl) => {
    const res = await createService({ name: 'Payments API', healthCheckUrl });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(detailPaths(res)).toEqual(['healthCheckUrl']);
    expect(await Service.countDocuments()).toBe(0);
  });

  it('accepts a plain http health URL', async () => {
    const res = await createService({
      name: 'Payments API',
      healthCheckUrl: 'http://localhost:4000/health',
    });

    expect(res.status).toBe(201);
  });

  it('treats an empty health URL as no health check', async () => {
    const res = await createService({ name: 'Payments API', healthCheckUrl: '' });

    expect(res.status).toBe(201);
    expect(res.body).not.toHaveProperty('healthCheckUrl');
    const stored = await Service.findById(res.body._id).lean();
    expect(stored).not.toHaveProperty('healthCheckUrl');
  });

  it('returns 400 for an owner id that matches no user', async () => {
    const res = await createService({
      name: 'Payments API',
      owner: new mongoose.Types.ObjectId().toString(),
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([{ path: 'owner', message: 'User not found' }]);
  });

  it('returns 400 when the owner is a system user', async () => {
    const system = await User.create({
      name: 'System Monitor',
      email: 'system@example.com',
      isSystem: true,
    });

    const res = await createService({ name: 'Payments API', owner: system._id.toString() });

    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ path: 'owner', message: 'User not found' }]);
  });

  it('returns 400 for an owner that is not a valid id', async () => {
    const res = await createService({ name: 'Payments API', owner: 'abc' });

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['owner']);
  });

  it('returns 400 listing each missing field for an empty body', async () => {
    const res = await auth(request(app).post('/api/services')).send({});

    expect(res.status).toBe(400);
    expect(detailPaths(res).sort()).toEqual(['name', 'owner']);
  });

  it('accepts a 60-character name and rejects 61', async () => {
    const tooLong = await createService({ name: 'a'.repeat(61) });
    expect(tooLong.status).toBe(400);
    expect(detailPaths(tooLong)).toEqual(['name']);

    const atLimit = await createService({ name: 'a'.repeat(60) });
    expect(atLimit.status).toBe(201);
  });
});

describe('GET /api/services', () => {
  it('returns an empty list when there are no services', async () => {
    const res = await auth(request(app).get('/api/services'));

    expect(res.status).toBe(200);
    expect(res.body.items).toEqual([]);
  });

  it('lists services sorted by name, ignoring capitals, with owners populated', async () => {
    await createService({ name: 'search' });
    await createService({ name: 'Auth Service' });
    await createService({ name: 'Payments API' });

    const res = await auth(request(app).get('/api/services'));

    expect(res.status).toBe(200);
    expect(res.body.items.map((s) => s.name)).toEqual(['Auth Service', 'Payments API', 'search']);
    expect(res.body.items[0].owner.name).toBe('Riya Sharma');
  });
});

describe('GET /api/services/:id', () => {
  it('returns one service with its owner', async () => {
    const created = await createService({ name: 'Payments API' });

    const res = await auth(request(app).get(`/api/services/${created.body._id}`));

    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Payments API');
    expect(res.body.owner).toMatchObject({ _id: owner._id, name: 'Riya Sharma' });
  });

  it('returns 400 for an id that is not a valid ObjectId', async () => {
    const res = await auth(request(app).get('/api/services/not-an-id'));

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(detailPaths(res)).toEqual(['id']);
  });

  it('returns 404 for a valid id that matches no service', async () => {
    const id = new mongoose.Types.ObjectId().toString();

    const res = await auth(request(app).get(`/api/services/${id}`));

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.message).toBe('Service not found');
  });
});

describe('PATCH /api/services/:id', () => {
  let service;

  beforeEach(async () => {
    const res = await createService({
      name: 'Payments API',
      healthCheckUrl: 'https://payments.example.com/health',
    });
    service = res.body;
  });

  function patch(id, body) {
    return auth(request(app).patch(`/api/services/${id}`)).send(body);
  }

  it('updates the fields sent and leaves the rest alone', async () => {
    const res = await patch(service._id, { description: 'Takes the money' });

    expect(res.status).toBe(200);
    expect(res.body.description).toBe('Takes the money');
    expect(res.body.name).toBe('Payments API');
    expect(res.body.healthCheckUrl).toBe('https://payments.example.com/health');
    expect(res.body.owner.name).toBe('Riya Sharma');
  });

  it('returns 400 "Nothing to update" for an empty body', async () => {
    const res = await patch(service._id, {});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.message)).toContain('Nothing to update');
  });

  it("returns 409 when renaming to another service's name", async () => {
    await createService({ name: 'Auth Service' });

    const res = await patch(service._id, { name: 'auth service' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
    const stored = await Service.findById(service._id);
    expect(stored.name).toBe('Payments API');
  });

  it('lets a service keep its own name, or change only its capitals', async () => {
    const same = await patch(service._id, { name: 'Payments API' });
    expect(same.status).toBe(200);

    const recased = await patch(service._id, { name: 'PAYMENTS API' });
    expect(recased.status).toBe(200);
    expect(recased.body.name).toBe('PAYMENTS API');
  });

  it('resets health to "unknown" when the health URL changes', async () => {
    await Service.updateOne(
      { _id: service._id },
      { health: { status: 'down', consecutiveFailures: 3, lastError: 'timeout' } },
    );

    const res = await patch(service._id, { healthCheckUrl: 'https://new.example.com/health' });

    expect(res.status).toBe(200);
    expect(res.body.healthCheckUrl).toBe('https://new.example.com/health');
    expect(res.body.health.status).toBe('unknown');
    expect(res.body.health.consecutiveFailures).toBe(0);
    expect(res.body.health).not.toHaveProperty('lastError');
  });

  it('resets health and removes the URL when the health URL is set to empty', async () => {
    await Service.updateOne({ _id: service._id }, { health: { status: 'up' } });

    const res = await patch(service._id, { healthCheckUrl: '' });

    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty('healthCheckUrl');
    expect(res.body.health.status).toBe('unknown');
  });

  it('keeps health when the same health URL is sent again', async () => {
    await Service.updateOne({ _id: service._id }, { health: { status: 'up' } });

    const res = await patch(service._id, {
      healthCheckUrl: 'https://payments.example.com/health',
    });

    expect(res.status).toBe(200);
    expect(res.body.health.status).toBe('up');
  });

  it('returns 400 for an owner that is a system user', async () => {
    const system = await User.create({
      name: 'System Monitor',
      email: 'system@example.com',
      isSystem: true,
    });

    const res = await patch(service._id, { owner: system._id.toString() });

    expect(res.status).toBe(400);
    expect(detailPaths(res)).toEqual(['owner']);
  });

  it('returns 400 for a bad id and 404 for an unknown one', async () => {
    const bad = await patch('not-an-id', { description: 'x' });
    expect(bad.status).toBe(400);

    const unknown = await patch(new mongoose.Types.ObjectId().toString(), { description: 'x' });
    expect(unknown.status).toBe(404);
  });
});

describe('DELETE /api/services/:id', () => {
  let service;

  beforeEach(async () => {
    const res = await createService({ name: 'Payments API' });
    service = res.body;
  });

  function remove(id) {
    return auth(request(app).delete(`/api/services/${id}`));
  }

  it('deletes the service and returns 204 with no body', async () => {
    const res = await remove(service._id);

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(await Service.exists({ _id: service._id })).toBeNull();
  });

  it('returns 404 when deleting the same service twice', async () => {
    await remove(service._id);

    const res = await remove(service._id);

    expect(res.status).toBe(404);
  });

  it('returns 400 for a bad id', async () => {
    const res = await remove('not-an-id');

    expect(res.status).toBe(400);
  });

  it('returns 409 while the service has an unresolved incident', async () => {
    await incidents().insertOne({
      service: new mongoose.Types.ObjectId(service._id),
      status: 'open',
    });

    const res = await remove(service._id);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect(res.body.error.message).toBe(
      'This service has 1 unresolved incident(s). Resolve them before deleting it.',
    );
    expect(await Service.exists({ _id: service._id })).toBeTruthy();
  });

  it('allows deletion when all of its incidents are resolved', async () => {
    await incidents().insertOne({
      service: new mongoose.Types.ObjectId(service._id),
      status: 'resolved',
    });

    const res = await remove(service._id);

    expect(res.status).toBe(204);
  });

  it("is not blocked by another service's unresolved incident", async () => {
    await incidents().insertOne({ service: new mongoose.Types.ObjectId(), status: 'open' });

    const res = await remove(service._id);

    expect(res.status).toBe(204);
  });
});
