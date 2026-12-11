import { badGateway } from '../../../shared/errors/app_error.js';
import { SOURCE_INTRO } from '../recipe_prompt.js';
import type { AiProvider, AiSource, FetchFunction } from '../ai_types.js';
import { parseJsonReply } from './parse_json_reply.js';

const ENDPOINT = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';
const MAX_OUTPUT_TOKENS = 4096;
const REQUEST_TIMEOUT_MS = 90000;

export interface AnthropicProviderSettings {
  apiKey: string;
  model: string;
  fetchImpl?: FetchFunction;
}

const toContentBlock = (source: AiSource) =>
  source.kind === 'text'
    ? { type: 'text', text: source.text }
    : { type: 'image', source: { type: 'base64', media_type: source.mimeType, data: source.base64 } };

export const createAnthropicProvider = ({ apiKey, model, fetchImpl = fetch }: AnthropicProviderSettings): AiProvider => ({
  generate: async ({ system, sources }) => {
    let response: Response;
    try {
      response = await fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': API_VERSION },
        body: JSON.stringify({
          model,
          max_tokens: MAX_OUTPUT_TOKENS,
          system,
          messages: [{ role: 'user', content: [{ type: 'text', text: SOURCE_INTRO }, ...sources.map(toContentBlock)] }],
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw badGateway('The AI provider could not be reached');
    }

    if (!response.ok) {
      throw badGateway(`The AI provider answered with status ${response.status}`);
    }

    const payload = (await response.json().catch(() => null)) as { content?: Array<{ type: string; text?: string }> } | null;
    const text = payload?.content?.find((block) => block.type === 'text')?.text;
    if (!text) {
      throw badGateway('The AI provider returned an empty answer');
    }
    return parseJsonReply(text);
  },
});
