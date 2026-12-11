import { describe, expect, it } from 'vitest';
import { createAnthropicProvider } from '../../src/modules/ai/providers/anthropic_provider.js';
import { createOpenAiProvider } from '../../src/modules/ai/providers/openai_provider.js';
import { createAiProvider } from '../../src/modules/ai/providers/provider_factory.js';
import type { AiRequest, FetchFunction } from '../../src/modules/ai/ai_types.js';

const REQUEST: AiRequest = {
  system: 'system prompt',
  sources: [
    { kind: 'text', text: 'page text' },
    { kind: 'image', mimeType: 'image/png', base64: 'AAAA' },
  ],
};

interface Recorded {
  url: string;
  init: RequestInit;
}

const fakeFetch = (payload: unknown, status = 200): { fetchImpl: FetchFunction; calls: Recorded[] } => {
  const calls: Recorded[] = [];
  const fetchImpl: FetchFunction = async (url, init) => {
    calls.push({ url, init: init ?? {} });
    return new Response(JSON.stringify(payload), { status });
  };
  return { fetchImpl, calls };
};

describe('anthropic provider', () => {
  it('sends the messages request and parses the json answer', async () => {
    const { fetchImpl, calls } = fakeFetch({ content: [{ type: 'text', text: 'Here: {"title": "Crepes"}' }] });
    const result = await createAnthropicProvider({ apiKey: 'key', model: 'model-x', fetchImpl }).generate(REQUEST);

    expect(result).toEqual({ title: 'Crepes' });
    expect(calls[0]?.url).toBe('https://api.anthropic.com/v1/messages');
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe('key');
    expect(headers['anthropic-version']).toBe('2023-06-01');
    const body = JSON.parse(calls[0]?.init.body as string);
    expect(body.model).toBe('model-x');
    expect(body.system).toBe('system prompt');
    expect(body.messages[0].content).toContainEqual({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } });
    expect(body.messages[0].content).toContainEqual({ type: 'text', text: 'page text' });
  });

  it('maps failures to bad gateway', async () => {
    const failing = fakeFetch({}, 500).fetchImpl;
    await expect(createAnthropicProvider({ apiKey: 'k', model: 'm', fetchImpl: failing }).generate(REQUEST)).rejects.toMatchObject({ status: 502 });

    const empty = fakeFetch({ content: [] }).fetchImpl;
    await expect(createAnthropicProvider({ apiKey: 'k', model: 'm', fetchImpl: empty }).generate(REQUEST)).rejects.toMatchObject({ status: 502 });

    const notJson = fakeFetch({ content: [{ type: 'text', text: 'no json here' }] }).fetchImpl;
    await expect(createAnthropicProvider({ apiKey: 'k', model: 'm', fetchImpl: notJson }).generate(REQUEST)).rejects.toMatchObject({ status: 502 });

    const unreachable: FetchFunction = async () => {
      throw new Error('offline');
    };
    await expect(createAnthropicProvider({ apiKey: 'k', model: 'm', fetchImpl: unreachable }).generate(REQUEST)).rejects.toMatchObject({ status: 502 });
  });
});

describe('openai provider', () => {
  it('sends the chat completion request and parses the json answer', async () => {
    const { fetchImpl, calls } = fakeFetch({ choices: [{ message: { content: '{"title": "Soup"}' } }] });
    const result = await createOpenAiProvider({ apiKey: 'key', model: 'gpt-x', fetchImpl }).generate(REQUEST);

    expect(result).toEqual({ title: 'Soup' });
    expect(calls[0]?.url).toBe('https://api.openai.com/v1/chat/completions');
    expect((calls[0]?.init.headers as Record<string, string>).authorization).toBe('Bearer key');
    const body = JSON.parse(calls[0]?.init.body as string);
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.messages[0]).toEqual({ role: 'system', content: 'system prompt' });
    expect(body.messages[1].content).toContainEqual({ type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } });
  });

  it('maps failures to bad gateway', async () => {
    const failing = fakeFetch({}, 429).fetchImpl;
    await expect(createOpenAiProvider({ apiKey: 'k', model: 'm', fetchImpl: failing }).generate(REQUEST)).rejects.toMatchObject({ status: 502 });

    const empty = fakeFetch({ choices: [] }).fetchImpl;
    await expect(createOpenAiProvider({ apiKey: 'k', model: 'm', fetchImpl: empty }).generate(REQUEST)).rejects.toMatchObject({ status: 502 });
  });
});

describe('createAiProvider', () => {
  it('returns null without api key', () => {
    expect(createAiProvider({ provider: 'anthropic', apiKey: '', model: 'm' })).toBeNull();
  });

  it('builds the configured provider', () => {
    expect(createAiProvider({ provider: 'anthropic', apiKey: 'k', model: 'm' })).not.toBeNull();
    expect(createAiProvider({ provider: 'openai', apiKey: 'k', model: 'm' })).not.toBeNull();
  });
});
