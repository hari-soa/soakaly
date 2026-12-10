import { Router } from 'express';
import type { ApiModule } from '../../app.js';
import type { CategoryRepository } from './category_repository.js';

export const createCategoryModule = (categories: CategoryRepository): ApiModule => {
  const router = Router();

  router.get('/', async (_req, res) => {
    res.json({ data: await categories.list() });
  });

  return { path: '/categories', router };
};
