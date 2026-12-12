import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AiProvider, AiRequest } from '../../src/modules/ai/ai_types.js';
import type { SafeHttpClient } from '../../src/modules/ai/sources/safe_http_client.js';
import { PNG_IMAGE } from '../support/image_fixtures.js';
import { createTestContext } from '../support/test_context.js';
import type { TestContext } from '../support/test_context.js';

const MODEL_ANSWER = {
  title: 'Crepes',
  category: 'pastry',
  servings: 4,
  prepTimeMinutes: 20,
  ingredients: [{ name: 'Flour', quantity: '250 g' }],
  steps: ['Mix.', 'Cook.'],
};

const PAGE = '<html><head><title>Crepes</title></head><body><main>Mix the flour with the eggs and the milk then cook in a pan.</main></body></html>';

const requests: AiRequest[] = [];
let answer: unknown = MODEL_ANSWER;
let visitedUrls: string[] = [];

const provider: AiProvider = {
  generate: async (aiRequest) => {
    requests.push(aiRequest);
    return answer;
  },
};

const httpClient: SafeHttpClient = {
  get: async (url) => {
    visitedUrls.push(url);
    return { status: 200, contentType: 'text/html', body: Buffer.from(PAGE), finalUrl: new URL(url) };
  },
};

const frames = { extract: async () => [Buffer.from('frame')] };

let context: TestContext;
let configuredContext: TestContext;

beforeAll(async () => {
  context = await createTestContext({ overrides: { aiProvider: provider, httpClient, frames } });
  configuredContext = await createTestContext({ overrides: { aiProvider: null } });
});

beforeEach(async () => {
  answer = MODEL_ANSWER;
  requests.length = 0;
  visitedUrls = [];
  await context.reset();
  await configuredContext.reset();
});

afterAll(async () => {
  await context.close();
  await configuredContext.close();
});

const post = () => request(context.app).post('/api/v1/ai/recipe-drafts');

describe('POST /ai/recipe-drafts', () => {
  it('writes a draft from a web link and keeps the source url', async () => {
    const response = await post().send({ url: 'https://example.test/crepes' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ title: 'Crepes', category: 'pastry', sourceUrl: 'https://example.test/crepes' });
    expect(visitedUrls).toEqual(['https://example.test/crepes']);
    expect(requests[0]?.system).toContain('"pastry"');
    expect(requests[0]?.sources[0]).toMatchObject({ kind: 'text' });
  });

  it('writes a draft from pasted text', async () => {
    const response = await post().send({ text: 'Mix 250 g of flour with 3 eggs and cook the batter.' });
    expect(response.status).toBe(200);
    expect(response.body.sourceUrl).toBeNull();
    expect(visitedUrls).toEqual([]);
  });

  it('writes a draft from an uploaded image', async () => {
    const response = await post().attach('file', PNG_IMAGE, { filename: 'dish.png', contentType: 'image/png' });
    expect(response.status).toBe(200);
    expect(requests[0]?.sources[0]).toMatchObject({ kind: 'image', mimeType: 'image/png' });
  });

  it('writes a draft from an uploaded video', async () => {
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(16)]);
    const response = await post().attach('file', mp4, { filename: 'clip.mp4', contentType: 'video/mp4' });
    expect(response.status).toBe(200);
    expect(requests[0]?.sources).toEqual([{ kind: 'image', mimeType: 'image/jpeg', base64: Buffer.from('frame').toString('base64') }]);
  });

  it('works for signed-in users too and stores nothing', async () => {
    const user = await context.createUser();
    const response = await post().set('Authorization', user.authorization).send({ text: 'Mix 250 g of flour with 3 eggs and cook the batter.' });
    expect(response.status).toBe(200);
    const stored = await context.db.query('SELECT COUNT(*)::int AS count FROM recipes');
    expect(stored.rows[0]).toEqual({ count: 0 });
  });

  it('requires exactly one of url and text', async () => {
    expect((await post().send({})).status).toBe(400);
    expect((await post().send({ url: 'https://example.test', text: 'Mix 250 g of flour with 3 eggs and cook.' })).status).toBe(400);
    expect((await post().send({ text: 'short' })).status).toBe(400);
  });

  it('rejects invalid links', async () => {
    expect((await post().send({ url: 'not a link' })).status).toBe(400);
  });

  it('rejects unsupported files', async () => {
    const response = await post().attach('file', Buffer.from([1, 2, 0, 3]), { filename: 'a.bin', contentType: 'application/octet-stream' });
    expect(response.status).toBe(415);
  });

  it('answers 422 when the model finds no recipe', async () => {
    answer = { error: 'no_recipe' };
    const response = await post().send({ text: 'Today the weather is nice and the sky is blue.' });
    expect(response.status).toBe(422);
  });

  it('answers 503 when no ai provider is configured', async () => {
    const response = await request(configuredContext.app).post('/api/v1/ai/recipe-drafts').send({ text: 'Mix 250 g of flour with 3 eggs and cook.' });
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });

  it('limits anonymous callers to ten drafts per hour', async () => {
    const body = { text: 'Mix 250 g of flour with 3 eggs and cook the batter.' };
    for (let index = 0; index < 10; index += 1) {
      expect((await post().send(body)).status).toBe(200);
    }
    expect((await post().send(body)).status).toBe(429);
  });

  it('gives signed-in users their own limit', async () => {
    const body = { text: 'Mix 250 g of flour with 3 eggs and cook the batter.' };
    for (let index = 0; index < 10; index += 1) {
      await post().send(body);
    }
    const user = await context.createUser();
    expect((await post().set('Authorization', user.authorization).send(body)).status).toBe(200);
  });

  describe('language', () => {
    const ENGLISH_LINE = 'Write the whole recipe in English, whatever the language of the source.';
    const FRENCH_LINE = 'Write the whole recipe in French, whatever the language of the source.';
    const SOURCE_LINE = 'Write the recipe in the language of the source.';
    const TEXT = 'Mix 250 g of flour with 3 eggs and 50 cl of milk then cook the batter in a pan.';

    it('writes in the source language when no language is sent', async () => {
      await post().send({ text: TEXT });
      expect(requests[0]?.system).toContain(SOURCE_LINE);
    });

    it('asks for English or French for a text and a link', async () => {
      await post().send({ text: TEXT, language: 'en' });
      await post().send({ url: 'https://example.test/crepes', language: 'fr' });
      expect(requests[0]?.system).toContain(ENGLISH_LINE);
      expect(requests[0]?.system).not.toContain(SOURCE_LINE);
      expect(requests[1]?.system).toContain(FRENCH_LINE);
    });

    it('asks for the language of a file sent as multipart', async () => {
      const response = await post().field('language', 'fr').attach('file', PNG_IMAGE, { filename: 'dish.png', contentType: 'image/png' });
      expect(response.status).toBe(200);
      expect(requests[0]?.system).toContain(FRENCH_LINE);
    });

    it('refuses another language and does not call the AI', async () => {
      const json = await post().send({ text: TEXT, language: 'de' });
      const multipart = await post().field('language', 'es').attach('file', PNG_IMAGE, { filename: 'dish.png', contentType: 'image/png' });
      expect(json.status).toBe(400);
      expect(multipart.status).toBe(400);
      expect(requests).toEqual([]);
    });
  });
});
