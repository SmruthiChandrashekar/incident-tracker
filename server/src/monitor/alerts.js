import mongoose from 'mongoose';
import { nextSequence } from '../models/Counter.js';
import { Incident } from '../models/Incident.js';
import { Service } from '../models/Service.js';
import { User } from '../models/User.js';
import { logger } from '../lib/logger.js';
import { getSystemUser } from './systemUser.js';

// The one pipeline every detector uses (design.md section 8.1): the built-in health
// checker, the webhook and Uptime Kuma all call raiseAlert() and recordRecovery().
//
// dedupKey says which problem an alert is about, e.g. "<serviceId>:down". While an incident
// with that key is unresolved, more alerts are added to its timeline instead of opening
// new incidents. So one outage = one incident, whichever detector notices first.

const SOURCE_NAMES = {
  health_check: 'the health check',
  webhook: 'a webhook',
  uptime_kuma: 'Uptime Kuma',
};

// Alerts with the same key are handled one at a time, so two detectors firing at the same
// moment can't both see "no open incident" and open two. (This works because the API runs
// as one process; see the known limitations in design.md.)
const queues = new Map();

function oneAtATime(key, task) {
  const previous = queues.get(key) ?? Promise.resolve();
  const run = previous.then(task, task);
  const settled = run.catch(() => {});
  queues.set(key, settled);
  settled.then(() => {
    if (queues.get(key) === settled) queues.delete(key);
  });
  return run;
}

// A person may save the same incident at the same moment (optimistic concurrency, see the
// Incident model). The detector simply loads it again and retries; the person gets a 409.
async function withRetry(task, attempts = 3) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await task();
    } catch (err) {
      if (!(err instanceof mongoose.Error.VersionError) || attempt === attempts) throw err;
    }
  }
}

function findOpenIncident(dedupKey) {
  return Incident.findOne({ dedupKey, status: { $ne: 'resolved' } });
}

/**
 * Opens an incident for a problem, or adds the alert to the one already open.
 * @returns {{ incident, created: boolean }}
 */
export function raiseAlert({ serviceId, source, dedupKey, title, severity, message }) {
  return oneAtATime(dedupKey, () =>
    withRetry(async () => {
      const existing = await findOpenIncident(dedupKey);
      const sourceName = SOURCE_NAMES[source] ?? source;

      if (existing) {
        existing.alertCount += 1;
        existing.timeline.push({
          type: 'alert',
          message: `Alert from ${sourceName}: ${message || title}`,
        });
        await existing.save();
        return { incident: existing, created: false };
      }

      const service = await Service.findById(serviceId);
      if (!service) throw new Error(`raiseAlert: service ${serviceId} not found`);
      const [reporter, owner] = await Promise.all([
        getSystemUser(),
        User.findOne({ _id: service.owner, isSystem: false }),
      ]);

      const assignedText = owner ? `assigned to ${owner.name}` : 'unassigned';
      const incident = await Incident.create({
        number: await nextSequence('incident'),
        title,
        description: message ?? '',
        service: service._id,
        severity,
        assignee: owner?._id ?? null,
        reportedBy: reporter._id,
        source,
        dedupKey,
        alertCount: 1,
        timeline: [
          {
            type: 'created',
            message: `Opened automatically by ${sourceName} as ${severity}, ${assignedText}`,
          },
        ],
      });
      logger.warn({ incident: incident.number, dedupKey }, 'incident opened by alert');
      return { incident, created: true };
    }),
  );
}

/**
 * Notes that a problem has gone away. Never resolves: a person must write the root cause.
 * @returns {{ incident }} the incident it was added to, or { incident: null } if none is open.
 */
export function recordRecovery({ dedupKey, source, message }) {
  return oneAtATime(dedupKey, () =>
    withRetry(async () => {
      const incident = await findOpenIncident(dedupKey);
      if (!incident) return { incident: null };

      const sourceName = SOURCE_NAMES[source] ?? source;
      incident.timeline.push({
        type: 'recovery',
        message: `Recovery reported by ${sourceName}: ${message}`,
      });

      // Someone is already working on it, so move it to "monitoring" for them to confirm.
      // If it's still "open", nobody has looked at it yet: only log the recovery.
      if (['investigating', 'identified'].includes(incident.status)) {
        const from = incident.status;
        incident.status = 'monitoring';
        incident.timeline.push({
          type: 'status_change',
          message: `Status changed from ${from} to monitoring after the recovery`,
          from,
          to: 'monitoring',
        });
      }

      await incident.save();
      logger.info({ incident: incident.number, dedupKey }, 'recovery recorded');
      return { incident };
    }),
  );
}
