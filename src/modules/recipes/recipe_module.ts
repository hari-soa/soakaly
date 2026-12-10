import { Router } from 'express';
import type { RequestHandler } from 'express';
import type { ApiModule } from '../../app.js';
import { getAuthenticatedUserId } from '../../shared/auth/auth_middleware.js';
import type { AuthMiddleware } from '../../shared/auth/auth_middleware.js';
import { notFound } from '../../shared/errors/app_error.js';
import { parsePageRequest } from '../../shared/http/pagination.js';
import { createRateLimiter } from '../../shared/middleware/rate_limit.js';
import { readUploadedImage } from '../../shared/storage/image_upload.js';
import { MY_RECIPES_QUERY_SCHEMA, RECIPE_ID_SCHEMA, RECIPE_INPUT_SCHEMA } from './recipe_schemas.js';
import type { RecipeService } from './recipe_service.js';

const UPLOAD_RATE_WINDOW_MS = 60 * 60 * 1000;
const UPLOAD_RATE_LIMIT = 120;

export interface RecipeModuleDependencies {
  service: RecipeService;
  auth: AuthMiddleware;
  imageUpload: RequestHandler;
  extend?: (router: Router) => void;
}

export const parseRecipeId = (value: unknown): string => {
  const parsed = RECIPE_ID_SCHEMA.safeParse(value);
  if (!parsed.success) {
    throw notFound('Recipe not found');
  }
  return parsed.data;
};

export const createRecipeModule = ({ service, auth, imageUpload, extend }: RecipeModuleDependencies): ApiModule => {
  const router = Router();
  const uploadLimiter = createRateLimiter({ windowMs: UPLOAD_RATE_WINDOW_MS, limit: UPLOAD_RATE_LIMIT });

  router.get('/', auth.requireAuth, async (req, res) => {
    const { category, visibility, q } = MY_RECIPES_QUERY_SCHEMA.parse(req.query);
    const criteria = {
      categories: category,
      ...(visibility ? { visibility } : {}),
      ...(q ? { text: q } : {}),
    };
    res.json(await service.listOwn(getAuthenticatedUserId(req), criteria, parsePageRequest(req.query)));
  });

  router.post('/', auth.requireAuth, async (req, res) => {
    const input = RECIPE_INPUT_SCHEMA.parse(req.body);
    res.status(201).json(await service.create(getAuthenticatedUserId(req), input));
  });

  extend?.(router);

  router.get('/:recipeId', auth.optionalAuth, async (req, res) => {
    res.json(await service.get(parseRecipeId(req.params.recipeId), req.userId ?? null));
  });

  router.put('/:recipeId', auth.requireAuth, async (req, res) => {
    const input = RECIPE_INPUT_SCHEMA.parse(req.body);
    res.json(await service.update(getAuthenticatedUserId(req), parseRecipeId(req.params.recipeId), input));
  });

  router.delete('/:recipeId', auth.requireAuth, async (req, res) => {
    await service.remove(getAuthenticatedUserId(req), parseRecipeId(req.params.recipeId));
    res.status(204).end();
  });

  router.put('/:recipeId/image', auth.requireAuth, uploadLimiter, imageUpload, async (req, res) => {
    const image = readUploadedImage(req);
    res.json(await service.setImage(getAuthenticatedUserId(req), parseRecipeId(req.params.recipeId), image));
  });

  router.delete('/:recipeId/image', auth.requireAuth, async (req, res) => {
    res.json(await service.removeImage(getAuthenticatedUserId(req), parseRecipeId(req.params.recipeId)));
  });

  router.post('/:recipeId/copy', auth.requireAuth, async (req, res) => {
    res.status(201).json(await service.copy(getAuthenticatedUserId(req), parseRecipeId(req.params.recipeId)));
  });

  return { path: '/recipes', router };
};
