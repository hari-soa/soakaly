import { resolve } from 'node:path';
import cors from 'cors';
import express from 'express';
import type { Express, Router } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import type { AppConfig } from './config/env.js';
import { createDocsRouter } from './docs/docs_router.js';
import { errorHandler, notFoundHandler } from './shared/middleware/error_handler.js';

export interface ApiModule {
  path: string;
  router: Router;
}

export interface AppDependencies {
  config: AppConfig;
  modules: ApiModule[];
}

const API_PREFIX = '/api/v1';
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 1000;
const JSON_BODY_LIMIT = '2mb';

export const createApp = ({ config, modules }: AppDependencies): Express => {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', config.nodeEnv === 'production' ? 1 : false);

  app.use(createDocsRouter());
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: config.corsOrigins }));
  app.use(
    rateLimit({
      windowMs: RATE_LIMIT_WINDOW_MS,
      limit: RATE_LIMIT_MAX_REQUESTS,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
    }),
  );
  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use('/uploads', express.static(resolve(config.uploadsDir), { index: false }));

  app.get(`${API_PREFIX}/health`, (_req, res) => {
    res.json({ status: 'ok' });
  });

  modules.forEach((module) => {
    app.use(`${API_PREFIX}${module.path}`, module.router);
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};
