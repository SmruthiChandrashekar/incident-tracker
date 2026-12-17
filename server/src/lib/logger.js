import pino from 'pino';
import { env } from '../config/env.js';

const isDevelopment = env.NODE_ENV === 'development';

export const logger = pino({
  // Silent in tests so test output only shows test results.
  level: env.NODE_ENV === 'test' ? 'silent' : 'info',
  transport: isDevelopment ? { target: 'pino-pretty' } : undefined,
});
