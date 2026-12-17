import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from '../lib/logger.js';

// uri can be passed in so tests can connect to an in-memory database.
export async function connectDB(uri = env.MONGODB_URI) {
  await mongoose.connect(uri);
  logger.info('connected to MongoDB');
}

export async function disconnectDB() {
  await mongoose.disconnect();
  logger.info('disconnected from MongoDB');
}
