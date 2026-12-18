import { Service } from '../models/Service.js';
import { logger } from '../lib/logger.js';
import { decide } from './decide.js';
import { raiseAlert, recordRecovery } from './alerts.js';

// The built-in health checker (design.md section 8.2). Every interval it calls each
// service's health URL, lets decide() judge the result, saves the new health and acts.

const BAD_DEPENDENCY_VALUES = new Set(['down', 'fail', 'failed', 'error', 'unhealthy']);

// From a body like { "status": "error", "database": "down" } -> "database: down".
function failingDependencies(body) {
  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch {
    return '';
  }
  if (!parsed || typeof parsed !== 'object') return '';
  return Object.entries(parsed)
    .filter(
      ([key, value]) => key !== 'status' && BAD_DEPENDENCY_VALUES.has(String(value).toLowerCase()),
    )
    .map(([key, value]) => `${key}: ${value}`)
    .join(', ');
}

/**
 * Calls a health URL once and times it.
 * @returns {{ result: 'ok'|'slow'|'fail', latencyMs: number|null, error: string|null }}
 */
export async function probe(url, { timeoutMs, slowThresholdMs }) {
  const started = performance.now();
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'manual',
      headers: { 'User-Agent': 'incident-tracker-health-check' },
    });
    const body = await response.text();
    const latencyMs = Math.round(performance.now() - started);

    if (!response.ok) {
      const dependencies = failingDependencies(body);
      const error = `HTTP ${response.status}${dependencies ? ` (${dependencies})` : ''}`;
      return { result: 'fail', latencyMs, error };
    }
    if (latencyMs > slowThresholdMs) {
      return { result: 'slow', latencyMs, error: `Answered in ${latencyMs} ms` };
    }
    return { result: 'ok', latencyMs, error: null };
  } catch (err) {
    const timedOut = err.name === 'TimeoutError';
    const error = timedOut
      ? `No answer within ${timeoutMs} ms`
      : `Could not connect (${err.cause?.code ?? err.message})`;
    return { result: 'fail', latencyMs: null, error };
  }
}

// What to raise for each kind of problem decide() reports.
function alertFor(kind, service, error) {
  if (kind === 'down') {
    return {
      severity: 'SEV1',
      title: `Health check failing: ${service.name}`,
      message: `${service.healthCheckUrl} is failing: ${error}`,
    };
  }
  return {
    severity: 'SEV3',
    title: `High response time: ${service.name}`,
    message: `${service.healthCheckUrl} is slow: ${error}`,
  };
}

export async function checkService(service, options) {
  const url = service.healthCheckUrl;
  const { result, latencyMs, error } = await probe(url, options);
  const { health, action } = decide(service.health?.toObject?.() ?? service.health, result);

  // Only save if the URL is still the one we checked: if someone changed it meanwhile,
  // this result is about the old address.
  const saved = await Service.updateOne(
    { _id: service._id, healthCheckUrl: url },
    {
      $set: {
        health: {
          ...health,
          lastCheckedAt: new Date(),
          lastLatencyMs: latencyMs,
          lastError: error,
        },
      },
    },
  );
  if (saved.matchedCount === 0 || !action) return { result, action: null };

  if (action.type === 'alert') {
    await raiseAlert({
      serviceId: service._id,
      source: 'health_check',
      dedupKey: `${service._id}:${action.kind}`,
      ...alertFor(action.kind, service, error),
    });
  } else {
    // Healthy again: report it to whichever problem was open (down, slow, or both).
    const message = `${url} has been healthy for 2 checks in a row`;
    for (const kind of ['down', 'slow']) {
      await recordRecovery({ dedupKey: `${service._id}:${kind}`, source: 'health_check', message });
    }
  }
  return { result, action };
}

export async function checkAllServices(options) {
  const services = await Service.find({ healthCheckUrl: { $exists: true, $ne: '' } });
  // One slow or broken service must not hold up or stop the others.
  const results = await Promise.allSettled(
    services.map((service) => checkService(service, options)),
  );
  results.forEach((outcome, i) => {
    if (outcome.status === 'rejected') {
      logger.error(
        { err: outcome.reason, service: services[i].name },
        'health check failed to run',
      );
    }
  });
}

/**
 * Starts checking every intervalMs. Returns a stop() function.
 * The next round is scheduled when the current one finishes, so rounds never overlap.
 */
export function startHealthChecker({ intervalMs, timeoutMs, slowThresholdMs }) {
  let timer;
  let stopped = false;

  async function round() {
    try {
      await checkAllServices({ timeoutMs, slowThresholdMs });
    } catch (err) {
      logger.error({ err }, 'health check round failed');
    }
    if (!stopped) timer = setTimeout(round, intervalMs);
  }

  logger.info(`health checker started (every ${intervalMs} ms)`);
  timer = setTimeout(round, 1_000);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
