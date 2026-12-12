import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { buildExternalDependencies, buildModules } from '../../src/container.js';
import { buildFakeIdToken, createFakeVerifier } from '../support/fake_identity_verifier.js';
import { createFakeStorage } from '../support/fake_storage.js';
import { createTestDatabase } from '../support/pglite_database.js';
import type { TestDatabase } from '../support/pglite_database.js';
import { TEST_ENV } from '../support/test_config.js';

const { APPLE_CLIENT_ID: _removed, ...ENV_WITHOUT_APPLE } = TEST_ENV;

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase();
});

afterAll(async () => {
  await db.close();
});

describe('deployment without an Apple client id', () => {
  it('loads the configuration when the variable is missing', () => {
    expect(loadConfig(ENV_WITHOUT_APPLE).appleClientId).toBe('');
    expect(loadConfig({ ...ENV_WITHOUT_APPLE, APPLE_CLIENT_ID: '' }).appleClientId).toBe('');
  });

  it('starts the whole API and keeps the other sign in methods working', async () => {
    const config = loadConfig(ENV_WITHOUT_APPLE);
    const external = buildExternalDependencies(config);
    const app = createApp({
      config,
      modules: buildModules(config, db, {
        storage: createFakeStorage(),
        verifiers: { google: createFakeVerifier('google'), apple: external.verifiers.apple },
      }),
    });

    const health = await request(app).get('/api/v1/categories');
    expect(health.status).toBe(200);

    const apple = await request(app).post('/api/v1/auth/apple').send({ idToken: 'anything' });
    expect(apple.status).toBe(503);
    expect(apple.body.error.message).toBe('Apple sign in is not configured');

    const google = await request(app).post('/api/v1/auth/google').send({ idToken: buildFakeIdToken('google_subject', 'Marie', 'Curie') });
    expect(google.status).toBe(200);
    expect(google.body.status).toBe('registration_required');
  });
});
