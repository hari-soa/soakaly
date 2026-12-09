import { Router } from 'express';
import multer from 'multer';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { conflict, notFound } from '../../src/shared/errors/app_error.js';
import { buildTestConfig } from '../support/test_config.js';
import { z } from 'zod';

const buildFailingRouter = (): Router => {
  const router = Router();
  router.get('/not-found', () => {
    throw notFound('Missing thing');
  });
  router.get('/conflict', async () => {
    throw conflict('Already there');
  });
  router.get('/validation', () => {
    z.object({ name: z.string() }).parse({});
  });
  router.get('/boom', () => {
    throw new Error('boom');
  });
  router.get('/multer', () => {
    throw new multer.MulterError('LIMIT_FILE_SIZE');
  });
  router.post('/json', (req, res) => {
    res.json(req.body);
  });
  return router;
};

const buildApp = () => createApp({ config: buildTestConfig(), modules: [{ path: '/failing', router: buildFailingRouter() }] });

describe('app', () => {
  it('answers the health check', async () => {
    const response = await request(buildApp()).get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('serves the openapi document and the docs', async () => {
    const app = buildApp();

    const raw = await request(app).get('/openapi.yml');
    const docs = await request(app).get('/docs/');

    expect(raw.status).toBe(200);
    expect(raw.text).toContain('openapi: 3.1.0');
    expect(docs.status).toBe(200);
  });

  it('answers 404 for unknown routes', async () => {
    const response = await request(buildApp()).get('/api/v1/nothing');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('maps application errors', async () => {
    const app = buildApp();

    const missing = await request(app).get('/api/v1/failing/not-found');
    const duplicate = await request(app).get('/api/v1/failing/conflict');

    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Missing thing' } });
    expect(duplicate.status).toBe(409);
  });

  it('maps validation errors with issue details', async () => {
    const response = await request(buildApp()).get('/api/v1/failing/validation');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details[0].path).toBe('name');
  });

  it('maps upload size errors', async () => {
    const response = await request(buildApp()).get('/api/v1/failing/multer');

    expect(response.status).toBe(413);
  });

  it('maps malformed json bodies', async () => {
    const response = await request(buildApp())
      .post('/api/v1/failing/json')
      .set('Content-Type', 'application/json')
      .send('{bad');

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe('Malformed JSON body');
  });

  it('hides unexpected errors', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await request(buildApp()).get('/api/v1/failing/boom');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error' } });
    spy.mockRestore();
  });
});
