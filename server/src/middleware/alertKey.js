import { createHash, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

// Alerting tools don't log in. They prove who they are with a shared secret in the
// X-Alert-Key header (never in the URL, which ends up in logs).

const sha256 = (text) => createHash('sha256').update(text).digest();

export function requireAlertKey(req, res, next) {
  if (!env.ALERT_API_KEY) {
    throw new AppError(
      503,
      'ALERTS_DISABLED',
      'The alerts webhook is off: ALERT_API_KEY is not set',
    );
  }
  const sent = req.get('X-Alert-Key') ?? '';
  // Hashing first makes both sides the same length, and timingSafeEqual compares them in
  // constant time, so response times don't reveal how much of a guess was right.
  if (!timingSafeEqual(sha256(sent), sha256(env.ALERT_API_KEY))) {
    throw new AppError(401, 'UNAUTHORIZED', 'Missing or wrong X-Alert-Key header');
  }
  next();
}
