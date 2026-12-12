import { describe, expect, it } from 'vitest';
import { buildPoolSettings } from '../../src/db/pool.js';
import { buildTestConfig } from '../support/test_config.js';

describe('buildPoolSettings', () => {
  it('connects without tls by default', () => {
    const settings = buildPoolSettings(buildTestConfig());
    expect(settings.ssl).toBe(false);
    expect(settings.database).toBe('soakaly_test');
  });

  it('verifies the certificate when tls is on', () => {
    const settings = buildPoolSettings(
      buildTestConfig({ DB_HOST: 'ep-solitary-wave-pooler.c-9.eu-central-1.aws.neon.tech', DB_NAME: 'neondb', DB_USER: 'neondb_owner', DB_SSL: 'true' }),
    );
    expect(settings).toMatchObject({
      host: 'ep-solitary-wave-pooler.c-9.eu-central-1.aws.neon.tech',
      database: 'neondb',
      user: 'neondb_owner',
      ssl: { rejectUnauthorized: true },
    });
  });
});
