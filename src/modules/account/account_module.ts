import { Router } from 'express';
import type { ApiModule } from '../../app.js';
import { createRateLimiter } from '../../shared/middleware/rate_limit.js';
import { getAuthenticatedUserId } from '../../shared/auth/auth_middleware.js';
import type { AuthMiddleware } from '../../shared/auth/auth_middleware.js';
import { readUploadedImage } from '../../shared/storage/image_upload.js';
import type { RequestHandler } from 'express';
import { UPDATE_ME_SCHEMA } from './account_schemas.js';
import type { AccountService } from './account_service.js';

const UPLOAD_RATE_WINDOW_MS = 60 * 60 * 1000;
const UPLOAD_RATE_LIMIT = 60;

export interface AccountModuleDependencies {
  service: AccountService;
  auth: AuthMiddleware;
  imageUpload: RequestHandler;
}

export const createAccountModule = ({ service, auth, imageUpload }: AccountModuleDependencies): ApiModule => {
  const router = Router();
  const uploadLimiter = createRateLimiter({ windowMs: UPLOAD_RATE_WINDOW_MS, limit: UPLOAD_RATE_LIMIT });

  router.use(auth.requireAuth);

  router.get('/', async (req, res) => {
    res.json(await service.getMe(getAuthenticatedUserId(req)));
  });

  router.patch('/', async (req, res) => {
    const input = UPDATE_ME_SCHEMA.parse(req.body);
    res.json(await service.updateMe(getAuthenticatedUserId(req), input));
  });

  router.delete('/', async (req, res) => {
    await service.deleteAccount(getAuthenticatedUserId(req));
    res.status(204).end();
  });

  router.put('/avatar', uploadLimiter, imageUpload, async (req, res) => {
    const image = readUploadedImage(req);
    res.json(await service.setAvatar(getAuthenticatedUserId(req), image));
  });

  router.delete('/avatar', async (req, res) => {
    res.json(await service.removeAvatar(getAuthenticatedUserId(req)));
  });

  return { path: '/me', router };
};
