// Decides what one health check result means (design.md section 8.2).
//
// It's a pure function: no network, no database, no clock. Given the service's health so
// far and the latest result, it returns the new health and what to do about it. That makes
// every rule easy to test on its own (tests/decide.test.js).

// How many results in a row it takes before acting. One bad check is usually a blip.
export const FAILS_TO_ALERT = 3;
export const SLOWS_TO_ALERT = 3;
export const OKS_TO_RECOVER = 2;
// While a problem lasts, alert again every this many checks (10 minutes at the default 30 s).
// That adds to the open incident's alert count, or opens a new one if it was resolved.
export const REMIND_EVERY = 20;

export const EMPTY_HEALTH = {
  status: 'unknown',
  consecutiveFailures: 0,
  consecutiveSlow: 0,
  consecutiveSuccesses: 0,
};

// True on the check that crosses the threshold, then on every REMIND_EVERY-th check after it.
function isAlertMoment(count, threshold) {
  return count >= threshold && (count - threshold) % REMIND_EVERY === 0;
}

/**
 * @param {object} health  the service's current health (status and counters)
 * @param {'ok'|'slow'|'fail'} result  the latest check
 * @returns {{ health: object, action: null | { type: 'alert', kind: 'down'|'slow' } | { type: 'recovery' } }}
 */
export function decide(health, result) {
  const previous = { ...EMPTY_HEALTH, ...health };

  if (result === 'fail') {
    const consecutiveFailures = previous.consecutiveFailures + 1;
    const isDown = consecutiveFailures >= FAILS_TO_ALERT;
    return {
      health: {
        status: isDown ? 'down' : previous.status,
        consecutiveFailures,
        consecutiveSlow: 0,
        consecutiveSuccesses: 0,
      },
      action: isAlertMoment(consecutiveFailures, FAILS_TO_ALERT)
        ? { type: 'alert', kind: 'down' }
        : null,
    };
  }

  if (result === 'slow') {
    const consecutiveSlow = previous.consecutiveSlow + 1;
    // A slow answer is still an answer, so it ends a run of failures, but it isn't enough to
    // call a "down" service recovered.
    let status = previous.status;
    if (consecutiveSlow >= SLOWS_TO_ALERT && status !== 'down') status = 'degraded';
    if (status === 'unknown') status = 'up';
    return {
      health: { status, consecutiveFailures: 0, consecutiveSlow, consecutiveSuccesses: 0 },
      action: isAlertMoment(consecutiveSlow, SLOWS_TO_ALERT)
        ? { type: 'alert', kind: 'slow' }
        : null,
    };
  }

  if (result === 'ok') {
    const consecutiveSuccesses = previous.consecutiveSuccesses + 1;
    const wasUnhealthy = previous.status === 'down' || previous.status === 'degraded';
    const recovered = wasUnhealthy && consecutiveSuccesses >= OKS_TO_RECOVER;
    return {
      health: {
        status: wasUnhealthy && !recovered ? previous.status : 'up',
        consecutiveFailures: 0,
        consecutiveSlow: 0,
        consecutiveSuccesses,
      },
      action: recovered ? { type: 'recovery' } : null,
    };
  }

  throw new Error(`decide: unknown result "${result}"`);
}
