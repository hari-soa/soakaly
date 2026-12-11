import type { AppConfig } from '../../../config/env.js';
import type { AiProvider, FetchFunction } from '../ai_types.js';
import { createAnthropicProvider } from './anthropic_provider.js';
import { createOpenAiProvider } from './openai_provider.js';

export const createAiProvider = (settings: AppConfig['ai'], fetchImpl?: FetchFunction): AiProvider | null => {
  if (!settings.apiKey) {
    return null;
  }

  const providerSettings = { apiKey: settings.apiKey, model: settings.model, ...(fetchImpl ? { fetchImpl } : {}) };
  return settings.provider === 'openai' ? createOpenAiProvider(providerSettings) : createAnthropicProvider(providerSettings);
};
