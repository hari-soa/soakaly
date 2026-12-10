import { Router } from 'express';
import { z } from 'zod';
import type { ApiModule } from '../../app.js';
import type { AuthMiddleware } from '../../shared/auth/auth_middleware.js';
import { parsePageRequest } from '../../shared/http/pagination.js';
import { createRateLimiter } from '../../shared/middleware/rate_limit.js';
import { CATEGORY_FILTER_SCHEMA, SEARCH_TEXT_SCHEMA } from '../recipes/recipe_schemas.js';
import type { SearchService } from './search_service.js';

const SEARCH_RATE_WINDOW_MS = 60 * 1000;
const SEARCH_RATE_LIMIT = 60;

const USER_SEARCH_QUERY_SCHEMA = z.object({ q: SEARCH_TEXT_SCHEMA });

const RECIPE_SEARCH_QUERY_SCHEMA = z.object({ q: SEARCH_TEXT_SCHEMA, category: CATEGORY_FILTER_SCHEMA });

export const createSearchModule = (service: SearchService, auth: AuthMiddleware): ApiModule => {
  const router = Router();

  router.use(createRateLimiter({ windowMs: SEARCH_RATE_WINDOW_MS, limit: SEARCH_RATE_LIMIT }), auth.optionalAuth);

  router.get('/users', async (req, res) => {
    const { q } = USER_SEARCH_QUERY_SCHEMA.parse(req.query);
    res.json(await service.searchUsers(q, req.userId ?? null, parsePageRequest(req.query)));
  });

  router.get('/recipes', async (req, res) => {
    const { q, category } = RECIPE_SEARCH_QUERY_SCHEMA.parse(req.query);
    res.json(await service.searchRecipes(q, category, req.userId ?? null, parsePageRequest(req.query)));
  });

  return { path: '/search', router };
};
