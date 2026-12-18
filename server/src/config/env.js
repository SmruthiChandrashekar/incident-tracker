import dotenv from 'dotenv';
import { z } from 'zod';

// quiet: dotenv otherwise prints a banner line every time it loads.
dotenv.config({ quiet: true });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z
    .string({ error: 'is required' })
    .startsWith('mongodb', 'must be a MongoDB connection string'),
  JWT_SECRET: z.string({ error: 'is required' }).min(32, 'must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('1d'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  // Failed logins (and registrations) allowed per IP address every 15 minutes.
  AUTH_RATE_LIMIT: z.coerce.number().int().positive().default(10),
  // Automatic detection (phase 8). 0 turns the built-in health checker off.
  HEALTH_CHECK_INTERVAL_MS: z.coerce.number().int().min(0).default(30_000),
  HEALTH_CHECK_TIMEOUT_MS: z.coerce.number().int().positive().default(5_000),
  SLOW_THRESHOLD_MS: z.coerce.number().int().positive().default(2_000),
  // Shared secret that alerting tools send in the X-Alert-Key header. Unset = webhook off.
  ALERT_API_KEY: z.string().min(16, 'must be at least 16 characters').optional(),
  // AI assistance (phase 9). Without a key the AI features are simply turned off.
  GEMINI_API_KEY: z.string().optional(),
  AI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  // AI requests allowed per user every 15 minutes (each one costs money).
  AI_RATE_LIMIT: z.coerce.number().int().positive().default(30),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  // console.error, not the logger: the logger needs these settings to be created.
  console.error('Invalid environment variables:');
  for (const issue of result.error.issues) {
    console.error(`  ${issue.path.join('.')}: ${issue.message}`);
  }
  console.error('Copy server/.env.example to server/.env and fill in the values.');
  process.exit(1);
}

export const env = result.data;
