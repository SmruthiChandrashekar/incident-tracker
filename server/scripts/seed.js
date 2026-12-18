// Fills the database with demo data: 5 people, 5 services and 11 incidents in every status
// and severity, spread over the last four weeks.
//
//   npm run seed            only runs on an empty database
//   npm run seed -- --reset deletes ALL users, services and incidents first
//
// It goes through the same service functions as the API, so the timelines read exactly as
// they would after real use. Afterwards it moves the dates into the past.
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { logger } from '../src/lib/logger.js';
import { Counter } from '../src/models/Counter.js';
import { Incident } from '../src/models/Incident.js';
import { Service } from '../src/models/Service.js';
import { User } from '../src/models/User.js';
import { raiseAlert, recordRecovery } from '../src/monitor/alerts.js';
import { getSystemUser } from '../src/monitor/systemUser.js';
import { register } from '../src/services/auth.service.js';
import { addNote, changeStatus, createIncident } from '../src/services/incident.service.js';
import { createService } from '../src/services/service.service.js';

// Demo accounts only, for a local database. Every demo user has this password.
const DEMO_PASSWORD = 'demo-password-1';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const PEOPLE = {
  asha: { name: 'Asha Rao', email: 'asha@example.com' },
  ben: { name: 'Ben Carter', email: 'ben@example.com' },
  chen: { name: 'Chen Li', email: 'chen@example.com' },
  dana: { name: 'Dana Okafor', email: 'dana@example.com' },
  eli: { name: 'Eli Novak', email: 'eli@example.com' },
};

const SERVICES = {
  payments: { name: 'Payments API', owner: 'asha', description: 'Card payments and refunds' },
  auth: { name: 'Auth Service', owner: 'ben', description: 'Login, sign-up and sessions' },
  search: { name: 'Search', owner: 'chen', description: 'Product search and filters' },
  checkout: { name: 'Checkout Web', owner: 'dana', description: 'The checkout pages' },
  notify: { name: 'Notifications', owner: 'eli', description: 'Emails and push notifications' },
};

// Each step: [who, 'status', to, note?] | [who, 'note', text] | [who, 'resolve', rootCause, resolution]
const INCIDENTS = [
  {
    ago: 25 * DAY,
    stepMinutes: 12,
    reporter: 'dana',
    service: 'payments',
    severity: 'SEV1',
    title: 'Card payments failing with 502 errors',
    description: 'Every card payment fails at the last step. Customers see "Payment failed".',
    steps: [
      ['asha', 'status', 'investigating', 'Errors started at 14:02'],
      ['asha', 'note', 'A config deploy went out at 14:01. Checking what it changed.'],
      [
        'asha',
        'status',
        'identified',
        'The deploy points the payment client at the old provider URL',
      ],
      ['asha', 'status', 'monitoring', 'Rolled back the config deploy'],
      [
        'asha',
        'resolve',
        'A config deploy pointed the payment client at the old provider URL, which was shut down last month.',
        'Rolled back the deploy and added a startup check that fails if the provider URL does not answer.',
      ],
    ],
  },
  {
    ago: 18 * DAY,
    stepMinutes: 25,
    reporter: 'ben',
    service: 'auth',
    severity: 'SEV2',
    title: 'Password reset emails arrive 20 minutes late',
    steps: [
      ['ben', 'status', 'investigating'],
      [
        'eli',
        'note',
        'The email queue has 40,000 messages waiting. A marketing send is clogging it.',
      ],
      ['ben', 'status', 'identified'],
      [
        'ben',
        'resolve',
        'Password reset emails shared one queue with a large marketing send, so they waited behind it.',
        'Moved account emails to their own high-priority queue.',
      ],
    ],
  },
  {
    ago: 12 * DAY,
    stepMinutes: 40,
    reporter: 'chen',
    service: 'search',
    severity: 'SEV3',
    title: 'Search takes 4 to 6 seconds',
    description: 'Search works but is very slow since this morning.',
    steps: [
      ['chen', 'status', 'investigating'],
      ['chen', 'status', 'identified', 'The new "in stock" filter does a full collection scan'],
      [
        'chen',
        'resolve',
        'The new "in stock" filter had no database index, so every search scanned all products.',
        'Added a compound index on category and stock. Searches are back under 200 ms.',
      ],
    ],
  },
  {
    ago: 9 * DAY,
    stepMinutes: 30,
    reporter: 'eli',
    service: 'checkout',
    severity: 'SEV4',
    title: 'Typo on the order confirmation page',
    description: '"Your order has been recieved" should be "received".',
    steps: [
      ['dana', 'status', 'investigating'],
      [
        'dana',
        'resolve',
        'A typo in the confirmation page text, missed in review.',
        'Fixed the text and added the page to the spell-check step in CI.',
      ],
    ],
  },
  {
    ago: 6 * DAY,
    stepMinutes: 35,
    reporter: 'dana',
    service: 'notify',
    severity: 'SEV2',
    title: 'Android users get no push notifications',
    steps: [
      ['eli', 'status', 'investigating'],
      ['eli', 'note', 'iOS is fine. Android sends fail with "invalid credentials".'],
      ['eli', 'status', 'identified', 'The Android push key expired yesterday'],
      ['eli', 'status', 'monitoring', 'Uploaded a new key, sends are succeeding'],
      [
        'eli',
        'resolve',
        'The Android push credentials expired and nobody was reminded.',
        'Uploaded new credentials and added a calendar reminder 30 days before the next expiry.',
      ],
    ],
  },
  {
    ago: 1 * DAY,
    stepMinutes: 50,
    reporter: 'asha',
    service: 'payments',
    severity: 'SEV2',
    title: 'Refunds stuck in "pending"',
    description: 'Refunds requested since yesterday evening have not gone through.',
    steps: [
      ['asha', 'status', 'investigating'],
      ['asha', 'status', 'identified', 'The refund worker crashed on one malformed refund'],
      [
        'asha',
        'status',
        'monitoring',
        'Skipped the bad refund and restarted the worker. Watching the queue.',
      ],
    ],
  },
  {
    ago: 5 * HOUR,
    stepMinutes: 45,
    reporter: 'eli',
    service: 'search',
    severity: 'SEV3',
    title: 'Some product images missing in search results',
    steps: [
      ['chen', 'status', 'investigating'],
      ['chen', 'status', 'identified', 'Images uploaded after Tuesday have the wrong CDN path'],
    ],
  },
  {
    ago: 40 * MINUTE,
    stepMinutes: 6,
    reporter: 'ben',
    service: 'checkout',
    severity: 'SEV1',
    title: 'Checkout page returns 500 for some users',
    description:
      'About 1 in 10 checkouts fail with a server error. Started after the 10:30 release.',
    steps: [
      ['dana', 'status', 'investigating', 'Looking at the 10:30 release'],
      ['dana', 'note', 'Only users with a saved address in another country fail.'],
      ['asha', 'note', 'Payments look fine on our side, the request never reaches us.'],
    ],
  },
  {
    ago: 10 * MINUTE,
    stepMinutes: 1,
    reporter: 'chen',
    service: 'notify',
    severity: 'SEV3',
    assignee: null,
    title: 'Weekly digest email sent twice',
    description: 'Several users got the weekly digest twice this morning.',
    steps: [],
  },
];

// Incidents that the detectors opened by themselves (phase 8).
const ALERTS = [
  {
    ago: 3 * DAY,
    service: 'auth',
    source: 'health_check',
    dedupKey: 'down',
    title: 'Health check failing: Auth Service',
    severity: 'SEV1',
    message: 'http://auth.internal/health is failing: HTTP 503 (database: down)',
    investigatedBy: 'ben',
    recover: true,
    resolve: [
      'ben',
      'The auth database ran out of disk space because old session logs were never deleted.',
      'Deleted logs older than 30 days and added a daily clean-up job and a disk space alert.',
    ],
  },
  {
    ago: 15 * MINUTE,
    service: 'auth',
    source: 'uptime_kuma',
    dedupKey: 'down',
    title: 'Uptime Kuma: Auth Service is down',
    severity: 'SEV1',
    message: 'Connection timed out after 48 s',
  },
];

async function main() {
  // The app's own log lines (alerts opened, database connected) would bury the summary below.
  logger.level = 'error';
  const reset = process.argv.includes('--reset');
  await connectDB();

  const existing = await Incident.countDocuments();
  if (existing > 0 && !reset) {
    console.log(
      `The database already has ${existing} incidents, so nothing was changed.\n` +
        'Run "npm run seed -- --reset" to delete everything and load the demo data.',
    );
    return;
  }
  if (reset) {
    await Promise.all([
      User.deleteMany({}),
      Service.deleteMany({}),
      Incident.deleteMany({}),
      Counter.deleteMany({}),
    ]);
  }

  const users = {};
  for (const [key, person] of Object.entries(PEOPLE)) {
    users[key] = (await register({ ...person, password: DEMO_PASSWORD })).user;
  }
  await getSystemUser();

  const services = {};
  for (const [key, { owner, ...service }] of Object.entries(SERVICES)) {
    services[key] = await createService({ ...service, owner: users[owner]._id });
  }

  // Oldest first, so INC numbers go up with time.
  const plan = [
    ...INCIDENTS.map((incident) => ({ kind: 'manual', ...incident })),
    ...ALERTS.map((alert) => ({ kind: 'alert', ...alert })),
  ].sort((a, b) => b.ago - a.ago);

  for (const item of plan) {
    const id =
      item.kind === 'manual'
        ? await seedManual(item, users, services)
        : await seedAlert(item, users, services);
    await backdate(id, item.ago, item.stepMinutes ?? 15);
  }

  console.log(
    `Loaded ${Object.keys(users).length} people, ${Object.keys(services).length} services ` +
      `and ${plan.length} incidents.\n` +
      `Log in as ${PEOPLE.asha.email} (or any @example.com person) with password: ${DEMO_PASSWORD}`,
  );
}

async function seedManual(item, users, services) {
  const input = {
    service: services[item.service]._id,
    severity: item.severity,
    title: item.title,
    description: item.description,
  };
  if (item.assignee !== undefined) input.assignee = item.assignee;
  let incident = await createIncident(input, users[item.reporter]);

  for (const [who, action, ...args] of item.steps) {
    const user = users[who];
    if (action === 'status') {
      incident = await changeStatus(incident._id, { status: args[0], note: args[1] }, user);
    } else if (action === 'note') {
      incident = await addNote(incident._id, args[0], user);
    } else if (action === 'resolve') {
      incident = await changeStatus(
        incident._id,
        { status: 'resolved', rootCause: args[0], resolution: args[1] },
        user,
      );
    }
  }
  return incident._id;
}

async function seedAlert(item, users, services) {
  const service = services[item.service];
  const dedupKey = `${service._id}:${item.dedupKey}`;
  const { incident } = await raiseAlert({
    serviceId: service._id,
    source: item.source,
    dedupKey,
    title: item.title,
    severity: item.severity,
    message: item.message,
  });
  if (item.investigatedBy) {
    await changeStatus(incident._id, { status: 'investigating' }, users[item.investigatedBy]);
  }
  if (item.recover) {
    await recordRecovery({
      dedupKey,
      source: item.source,
      message: 'Health check is passing again',
    });
  }
  if (item.resolve) {
    const [who, rootCause, resolution] = item.resolve;
    await changeStatus(incident._id, { status: 'resolved', rootCause, resolution }, users[who]);
  }
  return incident._id;
}

// Moves an incident into the past: it started `ago` ms ago and each timeline entry came
// `stepMinutes` after the one before.
async function backdate(id, ago, stepMinutes) {
  const incident = await Incident.findById(id);
  const start = Date.now() - ago;
  const timeline = incident.timeline.map((entry, index) => ({
    ...entry.toObject(),
    createdAt: new Date(start + index * stepMinutes * MINUTE),
  }));
  const set = { startedAt: new Date(start), timeline };
  if (incident.status === 'resolved') set.resolvedAt = timeline.at(-1).createdAt;
  await Incident.updateOne({ _id: id }, { $set: set });
}

try {
  await main();
} catch (err) {
  console.error('Seeding failed:', err.message);
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState) await disconnectDB();
}
