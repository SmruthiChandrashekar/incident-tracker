import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

// Same error shape as every other error, plus how long to wait.
function tooManyRequests(req, res, _next, options) {
  const minutes = Math.ceil(options.windowMs / 60_000);
  res.status(429).json({
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: `Too many attempts. Please wait ${minutes} minutes and try again.`,
    },
  });
}

// Stops password guessing: each IP address gets AUTH_RATE_LIMIT failed logins per 15 minutes.
// Successful logins don't count, so a person who types their password right is never blocked.
export const loginLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: env.AUTH_RATE_LIMIT,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: tooManyRequests,
});

// Stops one IP address from creating accounts in bulk. Every attempt counts here.
export const registerLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: env.AUTH_RATE_LIMIT,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: tooManyRequests,
});

// AI calls cost money: each logged-in user gets AI_RATE_LIMIT of them per 15 minutes.
// Runs after requireAuth, so it can count per user instead of per IP address.
export const aiLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  limit: env.AI_RATE_LIMIT,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Too many AI requests. Please wait a few minutes and try again.',
      },
    });
  },
});
