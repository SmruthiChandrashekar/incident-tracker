import { NAME_COLLATION, Service } from '../models/Service.js';
import { raiseAlert, recordRecovery } from '../monitor/alerts.js';
import { AppError } from '../utils/AppError.js';

// Turns alerts from outside tools into raiseAlert / recordRecovery calls (design.md 8.3, 8.4).

async function findServiceByName(name) {
  const service = await Service.findOne({ name }).collation(NAME_COLLATION);
  if (!service) throw new AppError(404, 'NOT_FOUND', `No service named "${name}"`);
  return service;
}

// Keys are scoped to the service, so the same name on two services never collides.
// Without a dedupKey, alerts with the same title belong together.
function dedupKeyFor(service, alert) {
  const name = alert.dedupKey ?? `webhook:${alert.title.toLowerCase()}`;
  return `${service._id}:${name}`;
}

function summary(incident, extra) {
  return {
    ...extra,
    incident: incident && { _id: incident._id, number: incident.number, status: incident.status },
  };
}

export async function handleAlert(alert, source = 'webhook') {
  const service = await findServiceByName(alert.service);
  const dedupKey = dedupKeyFor(service, alert);

  if (alert.status === 'resolved') {
    const { incident } = await recordRecovery({
      dedupKey,
      source,
      message: alert.message || alert.title || 'The alert was resolved',
    });
    return { status: 200, body: summary(incident, { recovered: Boolean(incident) }) };
  }

  const { incident, created } = await raiseAlert({
    serviceId: service._id,
    source,
    dedupKey,
    title: alert.title,
    severity: alert.severity,
    message: alert.message,
  });
  return { status: created ? 201 : 200, body: summary(incident, { created }) };
}

const KUMA_DOWN = 0;
const KUMA_UP = 1;

export async function handleUptimeKuma(payload) {
  const { monitor, heartbeat } = payload;

  // Kuma's "Test" button, and "pending" or "maintenance" beats: nothing to do.
  if (!monitor || !heartbeat || ![KUMA_DOWN, KUMA_UP].includes(heartbeat.status)) {
    return { status: 200, body: { ignored: true, reason: 'Not a down or up notification' } };
  }

  // The Kuma monitor must have the same name as the service in this app. It uses the same
  // "down" key as the built-in health checker, so both detectors share one incident.
  return handleAlert(
    {
      service: monitor.name,
      status: heartbeat.status === KUMA_DOWN ? 'firing' : 'resolved',
      title: `Uptime Kuma: ${monitor.name} is down`,
      severity: 'SEV1',
      message: heartbeat.msg || payload.msg,
      dedupKey: 'down',
    },
    'uptime_kuma',
  );
}
