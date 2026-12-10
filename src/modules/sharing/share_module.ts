import { Router } from 'express';
import type { ApiModule } from '../../app.js';
import { getAuthenticatedUserId } from '../../shared/auth/auth_middleware.js';
import type { AuthMiddleware } from '../../shared/auth/auth_middleware.js';
import { parsePageRequest } from '../../shared/http/pagination.js';
import { parseRecipeId } from '../recipes/recipe_module.js';
import { parseUsername } from '../profiles/profile_module.js';
import { SHARE_WITH_USERS_SCHEMA } from './share_schemas.js';
import type { ShareService } from './share_service.js';

export const createShareModules = (service: ShareService, auth: AuthMiddleware): ApiModule[] => {
  const recipeRouter = Router();

  recipeRouter.get('/shared-with-me', auth.requireAuth, async (req, res) => {
    res.json(await service.listSharedWithMe(getAuthenticatedUserId(req), parsePageRequest(req.query)));
  });

  recipeRouter.put('/:recipeId/share-link', auth.requireAuth, async (req, res) => {
    res.json(await service.createShareLink(getAuthenticatedUserId(req), parseRecipeId(req.params.recipeId)));
  });

  recipeRouter.delete('/:recipeId/share-link', auth.requireAuth, async (req, res) => {
    await service.revokeShareLink(getAuthenticatedUserId(req), parseRecipeId(req.params.recipeId));
    res.status(204).end();
  });

  recipeRouter.get('/:recipeId/shares', auth.requireAuth, async (req, res) => {
    res.json({ data: await service.listRecipients(getAuthenticatedUserId(req), parseRecipeId(req.params.recipeId)) });
  });

  recipeRouter.post('/:recipeId/shares', auth.requireAuth, async (req, res) => {
    const { usernames } = SHARE_WITH_USERS_SCHEMA.parse(req.body);
    res.json({
      data: await service.shareWithUsers(getAuthenticatedUserId(req), parseRecipeId(req.params.recipeId), usernames),
    });
  });

  recipeRouter.delete('/:recipeId/shares/:username', auth.requireAuth, async (req, res) => {
    await service.unshare(getAuthenticatedUserId(req), parseRecipeId(req.params.recipeId), parseUsername(req.params.username));
    res.status(204).end();
  });

  const sharedRouter = Router();

  sharedRouter.get('/:token', auth.optionalAuth, async (req, res) => {
    res.json(await service.getSharedRecipe(String(req.params.token), req.userId ?? null));
  });

  return [
    { path: '/recipes', router: recipeRouter },
    { path: '/shared', router: sharedRouter },
  ];
};
