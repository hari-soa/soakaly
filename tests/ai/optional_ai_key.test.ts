import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { buildExternalDependencies, buildModules } from '../../src/container.js';
import { createFakeStorage } from '../support/fake_storage.js';
import { createTestDatabase } from '../support/pglite_database.js';
import type { TestDatabase } from '../support/pglite_database.js';
import { TEST_ENV } from '../support/test_config.js';

const { AI_API_KEY: _key, ...ENV_WITHOUT_AI } = TEST_ENV;

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase();
});

afterAll(async () => {
  await db.close();
});

describe('deployment without an AI key', () => {
  it('defaults to Anthropic with its default model when the variables are missing', () => {
    const config = loadConfig(ENV_WITHOUT_AI);
    expect(config.ai).toEqual({ provider: 'anthropic', apiKey: '', model: 'claude-sonnet-5-5' });
  });

  it('builds no provider and the API still starts', async () => {
    const config = loadConfig(ENV_WITHOUT_AI);
    const external = buildExternalDependencies(config);
    expect(external.aiProvider).toBeNull();

    const app = createApp({ config, modules: buildModules(config, db, { storage: createFakeStorage() }) });

    expect((await request(app).get('/api/v1/categories')).status).toBe(200);

    const draft = await request(app).post('/api/v1/ai/recipe-drafts').send({ text: 'Mix 250 g of flour with 3 eggs and cook the batter.' });
    expect(draft.status).toBe(503);
    expect(draft.body.error.message).toBe('AI recipe import is not configured');
  });

  it('builds the provider as soon as a key is present', () => {
    expect(buildExternalDependencies(loadConfig({ ...ENV_WITHOUT_AI, AI_API_KEY: 'sk-ant-test' })).aiProvider).not.toBeNull();
  });
});
