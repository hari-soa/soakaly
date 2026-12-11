import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listOperations, loadOpenApiDocument } from '../support/openapi_document.js';
import { createTestContext } from '../support/test_context.js';
import type { TestContext } from '../support/test_context.js';

const BASE_PATH = '/api/v1';
const PLACEHOLDER_ID = '00000000-0000-0000-0000-000000000000';

let context: TestContext;

beforeAll(async () => {
  context = await createTestContext();
});

afterAll(async () => {
  await context.close();
});

const fillPath = (path: string) => path.replace(/\{[^}]+\}/g, PLACEHOLDER_ID);

describe('openapi route coverage', () => {
  const operations = listOperations(loadOpenApiDocument());

  it.each(operations.map(({ method, path }) => [method, path]))('%s %s is implemented', async (method, path) => {
    const response = await request(context.app)[method as 'get'](`${BASE_PATH}${fillPath(path as string)}`);
    const isMissingRoute = response.status === 404 && response.body?.error?.message === 'Route not found';
    expect(isMissingRoute).toBe(false);
  });
});
