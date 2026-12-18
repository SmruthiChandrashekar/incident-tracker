import { describe, it, expect } from 'vitest';
import { decide, EMPTY_HEALTH, REMIND_EVERY } from '../src/monitor/decide.js';

// Feeds results through decide() one by one, like the health checker does every 30 s.
function run(results, start = EMPTY_HEALTH) {
  let health = start;
  const actions = [];
  for (const result of results) {
    const next = decide(health, result);
    health = next.health;
    actions.push(next.action);
  }
  return { health, actions };
}

const repeat = (result, times) => Array(times).fill(result);
const ALERT_DOWN = { type: 'alert', kind: 'down' };
const ALERT_SLOW = { type: 'alert', kind: 'slow' };
const RECOVERY = { type: 'recovery' };

describe('decide()', () => {
  it('a healthy check marks an unknown service as up, with nothing to do', () => {
    expect(decide(EMPTY_HEALTH, 'ok')).toEqual({
      health: { status: 'up', consecutiveFailures: 0, consecutiveSlow: 0, consecutiveSuccesses: 1 },
      action: null,
    });
  });

  it('does not change the health object it was given', () => {
    const health = { ...EMPTY_HEALTH };
    decide(health, 'fail');
    expect(health).toEqual(EMPTY_HEALTH);
  });

  it('accepts health saved before the slow counter existed', () => {
    const { health } = decide({ status: 'up', consecutiveFailures: 0 }, 'slow');
    expect(health.consecutiveSlow).toBe(1);
  });

  it('rejects an unknown result', () => {
    expect(() => decide(EMPTY_HEALTH, 'maybe')).toThrow('unknown result');
  });

  describe('failures', () => {
    it('ignores one or two failures (a blip), then alerts on the third', () => {
      const { health, actions } = run(['ok', 'fail', 'fail', 'fail']);
      expect(actions).toEqual([null, null, null, ALERT_DOWN]);
      expect(health.status).toBe('down');
      expect(health.consecutiveFailures).toBe(3);
    });

    it('stays "up" during the first two failures', () => {
      expect(run(['ok', 'fail', 'fail']).health.status).toBe('up');
    });

    it('does not alert again on every check while still down', () => {
      const { actions } = run(repeat('fail', 3 + REMIND_EVERY - 1));
      expect(actions.filter(Boolean)).toEqual([ALERT_DOWN]);
    });

    it(`reminds every ${REMIND_EVERY} checks while the outage lasts`, () => {
      const { actions } = run(repeat('fail', 3 + 2 * REMIND_EVERY));
      const alertAt = actions.flatMap((action, i) => (action ? [i + 1] : []));
      expect(alertAt).toEqual([3, 3 + REMIND_EVERY, 3 + 2 * REMIND_EVERY]);
    });

    it('a healthy check in between starts the count again', () => {
      const { actions } = run(['fail', 'fail', 'ok', 'fail', 'fail']);
      expect(actions.every((action) => action === null)).toBe(true);
    });

    it('a slow answer also ends a run of failures', () => {
      const { actions } = run(['fail', 'fail', 'slow', 'fail', 'fail']);
      expect(actions.some((action) => action?.kind === 'down')).toBe(false);
    });
  });

  describe('slow answers', () => {
    it('alerts on the third slow answer in a row and marks the service degraded', () => {
      const { health, actions } = run(['ok', 'slow', 'slow', 'slow']);
      expect(actions).toEqual([null, null, null, ALERT_SLOW]);
      expect(health.status).toBe('degraded');
    });

    it('keeps a "down" service down: answering slowly is not a recovery', () => {
      const { health, actions } = run([...repeat('fail', 3), ...repeat('slow', 3)]);
      expect(health.status).toBe('down');
      expect(actions.at(-1)).toEqual(ALERT_SLOW);
    });

    it('a healthy check in between starts the count again', () => {
      const { actions } = run(['slow', 'slow', 'ok', 'slow', 'slow']);
      expect(actions.every((action) => action === null)).toBe(true);
    });
  });

  describe('recovery', () => {
    it('needs two healthy checks in a row after being down', () => {
      const { health, actions } = run([...repeat('fail', 3), 'ok', 'ok']);
      expect(actions.slice(3)).toEqual([null, RECOVERY]);
      expect(health.status).toBe('up');
    });

    it('one healthy check is not enough: the service stays down', () => {
      expect(run([...repeat('fail', 3), 'ok']).health.status).toBe('down');
    });

    it('a failure between the healthy checks means no recovery yet', () => {
      const { actions, health } = run([...repeat('fail', 3), 'ok', 'fail', 'ok']);
      expect(actions).not.toContainEqual(RECOVERY);
      expect(health.status).toBe('down');
    });

    it('also recovers from degraded', () => {
      const { actions } = run([...repeat('slow', 3), 'ok', 'ok']);
      expect(actions.at(-1)).toEqual(RECOVERY);
    });

    it('reports a recovery only once', () => {
      const { actions } = run([...repeat('fail', 3), ...repeat('ok', 5)]);
      expect(actions.filter((action) => action?.type === 'recovery')).toHaveLength(1);
    });

    it('a service that was never unhealthy has nothing to recover from', () => {
      const { actions } = run(repeat('ok', 4));
      expect(actions.every((action) => action === null)).toBe(true);
    });
  });

  it('the full story: healthy, outage, recovery, then a new outage alerts again', () => {
    const { actions } = run([
      'ok',
      ...repeat('fail', 3), // alert
      'ok',
      'ok', // recovery
      ...repeat('fail', 3), // a new outage alerts again
    ]);
    expect(actions.filter(Boolean)).toEqual([ALERT_DOWN, RECOVERY, ALERT_DOWN]);
  });
});
