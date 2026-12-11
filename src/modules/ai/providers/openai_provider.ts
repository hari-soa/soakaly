import { badGateway } from '../../../shared/errors/app_error.js';
import { SOURCE_INTRO } from '../recipe_prompt.js';
import type { AiProvider, AiSource, FetchFunction } from '../ai_types.js';
import { parseJsonReply } from './parse_json_reply.js';

const ENDPOINT = 'https://api.openai.com/v1/chat/completions';
const REQUEST_TIMEOUT_MS = 90000;

export interface OpenAiProviderSettings {
  apiKey: string;
  model: string;
  fetchImpl?: FetchFunction;
}

const toContentPart = (source: AiSource) =>
  source.kind === 'text'
    ? { type: 'text', text: source.text }
    : { type: 'image_url', image_url: { url: `data:${source.mimeType};base64,${source.base64}` } };

export const createOpenAiProvider = ({ apiKey, model, fetchImpl = fetch }: OpenAiProviderSettings): AiProvider => ({
  generate: async ({ system, sources }) => {
    let response: Response;
    try {
      response = await fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: [{ type: 'text', text: SOURCE_INTRO }, ...sources.map(toContentPart)] },
          ],
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw badGateway('The AI provider could not be reached');
    }

    if (!response.ok) {
      throw badGateway(`The AI provider answered with status ${response.status}`);
    }

    const payload = (await response.json().catch(() => null)) as { choices?: Array<{ message?: { content?: string } }> } | null;
    const text = payload?.choices?.[0]?.message?.content;
    if (!text) {
      throw badGateway('The AI provider returned an empty answer');
    }
    return parseJsonReply(text);
  },
});
