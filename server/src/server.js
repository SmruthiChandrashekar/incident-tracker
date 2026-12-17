import { app } from './app.js';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { logger } from './lib/logger.js';

try {
  await connectDB();
} catch (err) {
  logger.error(err, 'could not connect to MongoDB');
  process.exit(1);
}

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
  // server.close() only calls back once open connections have finished.
  await new Promise((resolve) => server.close(resolve));
  await disconnectDB();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
