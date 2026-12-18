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
