import { loadConfig } from '../../src/config/env.js';
import type { AppConfig } from '../../src/config/env.js';

export const TEST_ENV = {
  NODE_ENV: 'test',
  DB_NAME: 'soakaly_test',
  DB_USER: 'soakaly',
  DB_PASSWORD: 'secret',
  JWT_TOKEN: 'test_secret_with_more_than_thirty_two_characters',
  GOOGLE_CLIENT_ID: 'google-client-id',
  APPLE_CLIENT_ID: 'apple-client-id',
  AI_API_KEY: 'ai-key',
  UPLOADS_DIR: 'uploads_test',
} as const;

export const buildTestConfig = (overrides: Partial<Record<keyof typeof TEST_ENV | string, string>> = {}): AppConfig =>
  loadConfig({ ...TEST_ENV, ...overrides });
