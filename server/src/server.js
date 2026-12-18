import { app } from './app.js';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { logger } from './lib/logger.js';
import { getSystemUser } from './monitor/systemUser.js';
import { startHealthChecker } from './monitor/healthChecker.js';

try {
  await connectDB();
} catch (err) {
  logger.error(err, 'could not connect to MongoDB');
  process.exit(1);
}

// The user that incidents opened by detectors are reported by.
await getSystemUser();

// Not started in tests: they call the checker directly instead.
const stopHealthChecker =
  env.HEALTH_CHECK_INTERVAL_MS > 0
    ? startHealthChecker({
        intervalMs: env.HEALTH_CHECK_INTERVAL_MS,
        timeoutMs: env.HEALTH_CHECK_TIMEOUT_MS,
        slowThresholdMs: env.SLOW_THRESHOLD_MS,
      })
    : () => {};

const server = app.listen(env.PORT, () => {
  logger.info(`server listening on port ${env.PORT}`);
});

let shuttingDown = false;

async function shutdown(signal) {
  // Ignore a second Ctrl+C while the first shutdown is still running.
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;

  logger.info(`${signal} received, shutting down`);
  stopHealthChecker();
  // server.close() only calls back once open connections have finished.
  await new Promise((resolve) => server.close(resolve));
  await disconnectDB();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
