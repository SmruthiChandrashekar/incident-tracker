import pino from 'pino';
import { env } from '../config/env.js';

const isDevelopment = env.NODE_ENV === 'development';

export const logger = pino({
  // Silent in tests so test output only shows test results.
  level: env.NODE_ENV === 'test' ? 'silent' : 'info',
  transport: isDevelopment ? { target: 'pino-pretty' } : undefined,
  // Request logs include headers. Hide login tokens so anyone reading the logs can't
  // copy one and act as that user.
  redact: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-alert-key"]'],
});
