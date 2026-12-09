import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';
import { parse } from 'yaml';

const OPENAPI_PATH = fileURLToPath(new URL('../../openapi.yml', import.meta.url));

export const createDocsRouter = (): Router => {
  const router = Router();
  const raw = readFileSync(OPENAPI_PATH, 'utf8');
  const document = parse(raw) as Record<string, unknown>;

  router.get('/openapi.yml', (_req, res) => {
    res.type('application/yaml').send(raw);
  });
  router.use('/docs', swaggerUi.serve, swaggerUi.setup(document));

  return router;
};
