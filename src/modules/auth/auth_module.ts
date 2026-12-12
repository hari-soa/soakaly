import { Router } from 'express';
import type { ApiModule } from '../../app.js';
import { createRateLimiter } from '../../shared/middleware/rate_limit.js';
import {
  APPLE_SIGN_IN_SCHEMA,
  GOOGLE_SIGN_IN_SCHEMA,
  REGISTER_SCHEMA,
  USERNAME_AVAILABILITY_QUERY_SCHEMA,
} from './auth_schemas.js';
import type { AuthService } from './auth_service.js';

const AUTH_RATE_WINDOW_MS = 15 * 60 * 1000;
const AUTH_RATE_LIMIT = 30;

export const createAuthModule = (service: AuthService): ApiModule => {
  const router = Router();

  router.use(createRateLimiter({ windowMs: AUTH_RATE_WINDOW_MS, limit: AUTH_RATE_LIMIT }));

  router.post('/google', async (req, res) => {
    const { idToken } = GOOGLE_SIGN_IN_SCHEMA.parse(req.body);
    res.json(await service.signIn('google', idToken));
  });

  router.post('/apple', async (req, res) => {
    const { idToken, firstName, lastName } = APPLE_SIGN_IN_SCHEMA.parse(req.body);
    res.json(await service.signIn('apple', idToken, { firstName, lastName }));
  });

  router.post('/register', async (req, res) => {
    const input = REGISTER_SCHEMA.parse(req.body);
    const { session, created } = await service.register(input);
    res.status(created ? 201 : 200).json(session);
  });

  router.get('/username-availability', async (req, res) => {
    const { username } = USERNAME_AVAILABILITY_QUERY_SCHEMA.parse(req.query);
    res.json({ available: await service.isUsernameAvailable(username) });
  });

  return { path: '/auth', router };
};
