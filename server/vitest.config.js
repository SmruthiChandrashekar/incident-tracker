import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['tests/setup.js'],
    // Set before any test imports the app, so src/config/env.js passes validation.
    // MONGODB_URI is a placeholder: tests/setup.js connects to an in-memory database instead.
    env: {
      NODE_ENV: 'test',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/not-used-in-tests',
      JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long',
    },
    // The first run downloads a MongoDB binary, which can take a while.
    hookTimeout: 120_000,
  },
});
