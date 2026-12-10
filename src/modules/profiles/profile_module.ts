import { Router } from 'express';
import type { ApiModule } from '../../app.js';
import { getAuthenticatedUserId } from '../../shared/auth/auth_middleware.js';
import type { AuthMiddleware } from '../../shared/auth/auth_middleware.js';
import { notFound } from '../../shared/errors/app_error.js';
import { parsePageRequest } from '../../shared/http/pagination.js';
import { USERNAME_SCHEMA } from '../users/user_schemas.js';
import type { ProfileService } from './profile_service.js';

export const parseUsername = (value: unknown): string => {
  const parsed = USERNAME_SCHEMA.safeParse(value);
  if (!parsed.success) {
    throw notFound('User not found');
  }
  return parsed.data;
};

export const createProfileModule = (service: ProfileService, auth: AuthMiddleware): ApiModule => {
  const router = Router();

  router.get('/:username', auth.optionalAuth, async (req, res) => {
    res.json(await service.getProfile(parseUsername(req.params.username), req.userId ?? null));
  });

  router.get('/:username/recipes', auth.optionalAuth, async (req, res) => {
    res.json(await service.listRecipes(parseUsername(req.params.username), req.userId ?? null, parsePageRequest(req.query)));
  });

  router.put('/:username/follow', auth.requireAuth, async (req, res) => {
    await service.follow(getAuthenticatedUserId(req), parseUsername(req.params.username));
    res.status(204).end();
  });

  router.delete('/:username/follow', auth.requireAuth, async (req, res) => {
    await service.unfollow(getAuthenticatedUserId(req), parseUsername(req.params.username));
    res.status(204).end();
  });

  router.get('/:username/followers', auth.optionalAuth, async (req, res) => {
    res.json(await service.listFollowers(parseUsername(req.params.username), req.userId ?? null, parsePageRequest(req.query)));
  });

  router.get('/:username/following', auth.optionalAuth, async (req, res) => {
    res.json(await service.listFollowing(parseUsername(req.params.username), req.userId ?? null, parsePageRequest(req.query)));
  });

  return { path: '/users', router };
};
