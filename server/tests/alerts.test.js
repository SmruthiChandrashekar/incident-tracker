import { describe, it, expect, beforeEach, afterAll, beforeAll } from 'vitest';
import http from 'node:http';
import request from 'supertest';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Service } from '../src/models/Service.js';
import { Incident } from '../src/models/Incident.js';
import { Counter } from '../src/models/Counter.js';
import { raiseAlert, recordRecovery } from '../src/monitor/alerts.js';
import { checkService } from '../src/monitor/healthChecker.js';

const ALERT_KEY = 'test-alert-key-0123456789'; // set in vitest.config.js
let owner;
let token;
let service;

function sendAlert(body, key = ALERT_KEY) {
  const req = request(app).post('/api/alerts');
  if (key !== null) req.set('X-Alert-Key', key);
  return req.send(body);
}

function sendKuma(body) {
  return request(app).post('/api/alerts/uptime-kuma').set('X-Alert-Key', ALERT_KEY).send(body);
}

const firing = (extra) => ({
  service: 'Payments API',
  status: 'firing',
  title: 'Checkout failing',
  ...extra,
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Service.deleteMany({}),
    Incident.deleteMany({}),
    Counter.deleteMany({}),
  ]);
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Riya Sharma', email: 'riya@example.com', password: 'correct-horse-1' });
  token = res.body.token;
  owner = res.body.user;
  service = await Service.create({ name: 'Payments API', owner: owner._id });
});

describe('raiseAlert()', () => {
  const alert = () => ({
    serviceId: service._id,
    source: 'health_check',
    dedupKey: `${service._id}:down`,
    title: 'Health check failing: Payments API',
    severity: 'SEV1',
    message: 'HTTP 500 (database: down)',
  });

  it('opens an incident reported by the System Monitor and assigned to the owner', async () => {
    const { incident, created } = await raiseAlert(alert());

    expect(created).toBe(true);
    expect(incident.number).toBe(1);
    expect(incident.source).toBe('health_check');
    expect(incident.status).toBe('open');
    expect(incident.alertCount).toBe(1);
    expect(String(incident.assignee)).toBe(owner._id);
    const reporter = await User.findById(incident.reportedBy);
    expect(reporter).toMatchObject({ name: 'System Monitor', isSystem: true });
    expect(incident.timeline[0].message).toBe(
      'Opened automatically by the health check as SEV1, assigned to Riya Sharma',
    );
  });

  it('adds repeated alerts to the open incident instead of opening duplicates', async () => {
    await raiseAlert(alert());
    const second = await raiseAlert({ ...alert(), source: 'uptime_kuma', message: 'timeout' });

    expect(second.created).toBe(false);
    expect(await Incident.countDocuments()).toBe(1);
    expect(second.incident.alertCount).toBe(2);
    expect(second.incident.timeline.at(-1)).toMatchObject({
      type: 'alert',
      message: 'Alert from Uptime Kuma: timeout',
    });
  });

  it('opens only one incident when two detectors fire at the same moment', async () => {
    const results = await Promise.all([
      raiseAlert(alert()),
      raiseAlert(alert()),
      raiseAlert(alert()),
    ]);

    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(await Incident.countDocuments()).toBe(1);
    expect((await Incident.findOne()).alertCount).toBe(3);
  });

  it('opens a new incident once the previous one is resolved', async () => {
    const first = await raiseAlert(alert());
    await Incident.updateOne({ _id: first.incident._id }, { status: 'resolved' });

    const again = await raiseAlert(alert());
    expect(again.created).toBe(true);
    expect(again.incident.number).toBe(2);
  });

  it('keeps different problems apart (down vs slow)', async () => {
    await raiseAlert(alert());
    await raiseAlert({ ...alert(), dedupKey: `${service._id}:slow`, severity: 'SEV3' });
    expect(await Incident.countDocuments()).toBe(2);
  });
});

describe('recordRecovery()', () => {
  const dedupKey = () => `${service._id}:down`;

  async function openIncident(status) {
    const { incident } = await raiseAlert({
      serviceId: service._id,
      source: 'health_check',
      dedupKey: dedupKey(),
      title: 'Health check failing',
      severity: 'SEV1',
    });
    await Incident.updateOne({ _id: incident._id }, { status });
  }

  it('moves an incident someone is working on to monitoring', async () => {
    await openIncident('investigating');

    const { incident } = await recordRecovery({
      dedupKey: dedupKey(),
      source: 'health_check',
      message: 'healthy again',
    });

    expect(incident.status).toBe('monitoring');
    expect(incident.timeline.slice(-2).map((e) => e.type)).toEqual(['recovery', 'status_change']);
  });

  it('only logs the recovery if nobody has looked at the incident yet', async () => {
    await openIncident('open');

    const { incident } = await recordRecovery({
      dedupKey: dedupKey(),
      source: 'health_check',
      message: 'ok',
    });

    expect(incident.status).toBe('open');
    expect(incident.timeline.at(-1).type).toBe('recovery');
  });

  it('never resolves: a person must write the root cause', async () => {
    await openIncident('monitoring');

    const { incident } = await recordRecovery({
      dedupKey: dedupKey(),
      source: 'health_check',
      message: 'ok',
    });

    expect(incident.status).toBe('monitoring');
    expect(incident.resolvedAt).toBeUndefined();
  });

  it('does nothing when no incident is open for that problem', async () => {
    const { incident } = await recordRecovery({
      dedupKey: dedupKey(),
      source: 'health_check',
      message: 'ok',
    });
    expect(incident).toBeNull();
  });
});

describe('POST /api/alerts', () => {
  it('needs the X-Alert-Key header', async () => {
    expect((await sendAlert(firing(), null)).status).toBe(401);
    expect((await sendAlert(firing(), 'wrong-key-wrong-key')).status).toBe(401);
    expect(await Incident.countDocuments()).toBe(0);
  });

  it('does not accept a user login instead of the key', async () => {
    const res = await request(app)
      .post('/api/alerts')
      .set('Authorization', `Bearer ${token}`)
      .send(firing());
    expect(res.status).toBe(401);
  });

  it('opens an incident (201), then adds to it (200)', async () => {
    const first = await sendAlert(firing({ severity: 'SEV2', message: '5% of payments failing' }));
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ created: true, incident: { number: 1, status: 'open' } });

    const second = await sendAlert(firing());
    expect(second.status).toBe(200);
    expect(second.body).toMatchObject({ created: false, incident: { number: 1 } });

    const incident = await Incident.findOne();
    expect(incident).toMatchObject({ source: 'webhook', severity: 'SEV2', alertCount: 2 });
    expect(incident.description).toBe('5% of payments failing');
  });

  it('finds the service whatever the capitals', async () => {
    expect((await sendAlert(firing({ service: 'payments api' }))).status).toBe(201);
  });

  it('returns 404 for an unknown service', async () => {
    const res = await sendAlert(firing({ service: 'Nope' }));
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('No service named "Nope"');
  });

  it('treats different titles as different problems', async () => {
    await sendAlert(firing());
    await sendAlert(firing({ title: 'Refunds failing' }));
    expect(await Incident.countDocuments()).toBe(2);
  });

  it('joins the health checker\'s outage when dedupKey is "down"', async () => {
    await raiseAlert({
      serviceId: service._id,
      source: 'health_check',
      dedupKey: `${service._id}:down`,
      title: 'Health check failing: Payments API',
      severity: 'SEV1',
    });
    const res = await sendAlert(firing({ dedupKey: 'down' }));
    expect(res.status).toBe(200);
    expect(await Incident.countDocuments()).toBe(1);
  });

  it('status "resolved" records a recovery', async () => {
    await sendAlert(firing());
    await Incident.updateOne({}, { status: 'identified' });

    const res = await sendAlert({
      service: 'Payments API',
      status: 'resolved',
      title: 'Checkout failing',
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ recovered: true, incident: { status: 'monitoring' } });
  });

  it('"resolved" with nothing open says so', async () => {
    const res = await sendAlert({ service: 'Payments API', status: 'resolved', dedupKey: 'down' });
    expect(res.body).toEqual({ recovered: false, incident: null });
  });

  it('validates the body', async () => {
    const res = await sendAlert({ service: 'Payments API', status: 'firing', severity: 'SEV9' });
    expect(res.status).toBe(400);
    const paths = res.body.error.details.map((d) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['severity']));

    const noTitle = await sendAlert({
      service: 'Payments API',
      status: 'firing',
      dedupKey: 'down',
    });
    expect(noTitle.status).toBe(400);
    expect(noTitle.body.error.details).toEqual([
      { path: 'title', message: 'is required when status is "firing"' },
    ]);
  });
});

describe('POST /api/alerts/uptime-kuma', () => {
  // Shaped like what Kuma sends (server/notification-providers/webhook.js).
  const kuma = (status, msg = 'connect ECONNREFUSED') => ({
    heartbeat: { monitorID: 1, status, msg, time: '2026-12-18 10:00:00', ping: null },
    monitor: {
      id: 1,
      name: 'Payments API',
      url: 'http://host.docker.internal:4000/health',
      type: 'http',
    },
    msg: `[Payments API] [${status === 0 ? '🔴 Down' : '✅ Up'}] ${msg}`,
  });

  it('answers Kuma\'s "Test" button without doing anything', async () => {
    const res = await sendKuma({
      heartbeat: null,
      monitor: null,
      msg: 'Uptime Kuma Webhook Testing',
    });
    expect(res.status).toBe(200);
    expect(res.body.ignored).toBe(true);
    expect(await Incident.countDocuments()).toBe(0);
  });

  it('a "down" beat opens a SEV1 incident from Uptime Kuma', async () => {
    const res = await sendKuma(kuma(0));

    expect(res.status).toBe(201);
    const incident = await Incident.findOne();
    expect(incident).toMatchObject({
      source: 'uptime_kuma',
      severity: 'SEV1',
      dedupKey: `${service._id}:down`,
    });
    expect(incident.description).toBe('connect ECONNREFUSED');
  });

  it('shares one incident with the built-in health checker', async () => {
    await raiseAlert({
      serviceId: service._id,
      source: 'health_check',
      dedupKey: `${service._id}:down`,
      title: 'Health check failing: Payments API',
      severity: 'SEV1',
    });

    const res = await sendKuma(kuma(0));

    expect(res.status).toBe(200);
    expect(await Incident.countDocuments()).toBe(1);
    const incident = await Incident.findOne();
    expect(incident.alertCount).toBe(2);
    expect(incident.timeline.at(-1).message).toBe('Alert from Uptime Kuma: connect ECONNREFUSED');
  });

  it('an "up" beat records the recovery', async () => {
    await sendKuma(kuma(0));
    await Incident.updateOne({}, { status: 'investigating' });

    const res = await sendKuma(kuma(1, '200 - OK'));

    expect(res.body).toMatchObject({ recovered: true, incident: { status: 'monitoring' } });
  });

  it('ignores "pending" and "maintenance" beats', async () => {
    expect((await sendKuma(kuma(2))).body.ignored).toBe(true);
    expect((await sendKuma(kuma(3))).body.ignored).toBe(true);
    expect(await Incident.countDocuments()).toBe(0);
  });

  it("returns 404 when no service has the monitor's name", async () => {
    const body = kuma(0);
    body.monitor.name = 'Something else';
    expect((await sendKuma(body)).status).toBe(404);
  });
});

describe('the health checker against a real HTTP server', () => {
  let server;
  let mode = 'ok';
  let url;
  const options = { timeoutMs: 300, slowThresholdMs: 100 };

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const reply = (code, body) => {
        res.writeHead(code, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      if (mode === 'ok') return reply(200, { status: 'ok', database: 'up' });
      if (mode === 'broken') return reply(500, { status: 'error', database: 'down' });
      if (mode === 'slow') return setTimeout(() => reply(200, { status: 'ok' }), 150);
      // 'hang': never answers, so the checker's timeout has to kick in
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${server.address().port}/health`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(async () => {
    mode = 'ok';
    await Service.updateOne({ _id: service._id }, { healthCheckUrl: url });
  });

  async function check(times = 1) {
    let last;
    for (let i = 0; i < times; i += 1) {
      last = await checkService(await Service.findById(service._id), options);
    }
    return last;
  }

  it('saves the health and latency of each check', async () => {
    expect((await check()).result).toBe('ok');
    const { health } = await Service.findById(service._id);
    expect(health.status).toBe('up');
    expect(health.lastLatencyMs).toBeGreaterThanOrEqual(0);
    expect(health.lastCheckedAt).toBeInstanceOf(Date);
  });

  it('opens one SEV1 incident after three failures, naming the failing dependency', async () => {
    mode = 'broken';
    await check(5);

    const incidents = await Incident.find();
    expect(incidents).toHaveLength(1);
    expect(incidents[0]).toMatchObject({
      severity: 'SEV1',
      source: 'health_check',
      title: 'Health check failing: Payments API',
    });
    expect(incidents[0].description).toContain('HTTP 500 (database: down)');
    expect((await Service.findById(service._id)).health.status).toBe('down');
  });

  it('counts a timeout as a failure', async () => {
    mode = 'hang';
    const { result } = await check();
    expect(result).toBe('fail');
    expect((await Service.findById(service._id)).health.lastError).toBe('No answer within 300 ms');
  });

  it('counts a refused connection as a failure', async () => {
    await Service.updateOne({ _id: service._id }, { healthCheckUrl: 'http://127.0.0.1:1/health' });
    expect((await check()).result).toBe('fail');
  });

  it('raises a SEV3 for a service that keeps answering slowly', async () => {
    mode = 'slow';
    await check(3);
    const incident = await Incident.findOne();
    expect(incident).toMatchObject({ severity: 'SEV3', title: 'High response time: Payments API' });
  });

  it('records the recovery after two healthy checks', async () => {
    mode = 'broken';
    await check(3);
    await Incident.updateOne({}, { status: 'investigating' });

    mode = 'ok';
    await check(2);

    const incident = await Incident.findOne();
    expect(incident.status).toBe('monitoring');
    expect(incident.timeline.map((e) => e.type)).toContain('recovery');
    expect((await Service.findById(service._id)).health.status).toBe('up');
  });

  it('throws away a result if the URL was changed during the check', async () => {
    const stale = await Service.findById(service._id);
    await Service.updateOne(
      { _id: service._id },
      { healthCheckUrl: 'http://example.invalid/health' },
    );

    await checkService(stale, options);

    expect((await Service.findById(service._id)).health.lastCheckedAt).toBeUndefined();
  });
});
