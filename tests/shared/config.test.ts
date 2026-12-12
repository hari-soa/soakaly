import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/env.js';
import { TEST_ENV, buildTestConfig } from '../support/test_config.js';

describe('loadConfig', () => {
  it('applies defaults and converts sizes to bytes', () => {
    const config = buildTestConfig();

    expect(config.port).toBe(3000);
    expect(config.database.name).toBe('soakaly_test');
    expect(config.maxImageBytes).toBe(5 * 1024 * 1024);
    expect(config.ai.model).toBe('claude-sonnet-5-5');
  });

  it('uses the default model of the selected provider', () => {
    const config = buildTestConfig({ AI_PROVIDER: 'openai' });

    expect(config.ai.provider).toBe('openai');
    expect(config.ai.model).toBe('gpt-4o');
  });

  it('turns the sound transcription off by default and reads its settings', () => {
    expect(buildTestConfig().transcription).toEqual({ apiKey: '', model: 'whisper-1' });
    expect(buildTestConfig({ TRANSCRIPTION_API_KEY: 'k', TRANSCRIPTION_MODEL: 'm' }).transcription).toEqual({ apiKey: 'k', model: 'm' });
  });

  it('reuses the OpenAI key for the sound transcription unless another key is given', () => {
    expect(buildTestConfig({ AI_PROVIDER: 'openai', AI_API_KEY: 'openai-key' }).transcription.apiKey).toBe('openai-key');
    expect(buildTestConfig({ AI_PROVIDER: 'openai', AI_API_KEY: 'openai-key', TRANSCRIPTION_API_KEY: 'other' }).transcription.apiKey).toBe('other');
    expect(buildTestConfig({ AI_PROVIDER: 'anthropic', AI_API_KEY: 'claude-key' }).transcription.apiKey).toBe('');
  });

  it('keeps an explicit model and splits cors origins', () => {
    const config = buildTestConfig({ AI_MODEL: 'custom-model', CORS_ORIGIN: 'http://a.test, http://b.test' });

    expect(config.ai.model).toBe('custom-model');
    expect(config.corsOrigins).toEqual(['http://a.test', 'http://b.test']);
  });

  it('removes the trailing slash of public urls', () => {
    const config = buildTestConfig({ PUBLIC_API_URL: 'http://localhost:3000/' });

    expect(config.publicApiUrl).toBe('http://localhost:3000');
  });

  it('rejects a short jwt secret', () => {
    expect(() => loadConfig({ ...TEST_ENV, JWT_TOKEN: 'short' })).toThrow();
  });

  it('rejects missing database settings', () => {
    expect(() => loadConfig({ JWT_TOKEN: TEST_ENV.JWT_TOKEN })).toThrow();
  });

  it('disables database tls by default and enables it on request', () => {
    expect(buildTestConfig().database.ssl).toBe(false);
    expect(buildTestConfig({ DB_SSL: 'true' }).database.ssl).toBe(true);
  });

  it('rejects an invalid tls flag', () => {
    expect(() => buildTestConfig({ DB_SSL: 'maybe' })).toThrow();
  });
});
