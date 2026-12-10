import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createAuthMiddleware, getAuthenticatedUserId } from '../../src/shared/auth/auth_middleware.js';
import { createTokenService } from '../../src/shared/auth/token_service.js';
import { errorHandler } from '../../src/shared/middleware/error_handler.js';

const tokens = createTokenService({ secret: 'test_secret_with_more_than_thirty_two_characters', expiresIn: '1d' });

const buildApp = (existingUsers: string[]) => {
  const auth = createAuthMiddleware({ tokens, userExists: async (id) => existingUsers.includes(id) });
  const app = express();
  app.get('/required', auth.requireAuth, (req, res) => {
    res.json({ userId: getAuthenticatedUserId(req) });
  });
  app.get('/optional', auth.optionalAuth, (req, res) => {
    res.json({ userId: req.userId ?? null });
  });
  app.use(errorHandler);
  return app;
};

describe('auth middleware', () => {
  it('lets a valid bearer token through', async () => {
    const token = await tokens.signAccessToken('user-1');

    const response = await request(buildApp(['user-1'])).get('/required').set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ userId: 'user-1' });
  });

  it('answers 401 without a token, with a bad token or for a deleted user', async () => {
    const app = buildApp([]);
    const token = await tokens.signAccessToken('user-1');

    const missing = await request(app).get('/required');
    const garbage = await request(app).get('/required').set('Authorization', 'Bearer nope');
    const deleted = await request(app).get('/required').set('Authorization', `Bearer ${token}`);
    const wrongScheme = await request(app).get('/required').set('Authorization', `Basic ${token}`);

    expect([missing.status, garbage.status, deleted.status, wrongScheme.status]).toEqual([401, 401, 401, 401]);
    expect(missing.body.error.code).toBe('UNAUTHORIZED');
  });

  it('treats optional auth as anonymous when the token is missing or invalid', async () => {
    const app = buildApp(['user-1']);
    const token = await tokens.signAccessToken('user-1');

    const anonymous = await request(app).get('/optional');
    const invalid = await request(app).get('/optional').set('Authorization', 'Bearer nope');
    const signedIn = await request(app).get('/optional').set('Authorization', `Bearer ${token}`);

    expect(anonymous.body).toEqual({ userId: null });
    expect(invalid.body).toEqual({ userId: null });
    expect(signedIn.body).toEqual({ userId: 'user-1' });
  });
});
