import { Router } from 'express';
import type { RequestHandler } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { ApiModule } from '../../app.js';
import type { AuthMiddleware } from '../../shared/auth/auth_middleware.js';
import { badRequest } from '../../shared/errors/app_error.js';
import { createRateLimiter } from '../../shared/middleware/rate_limit.js';
import { DRAFT_LANGUAGES } from './ai_types.js';
import type { AiService } from './ai_service.js';

const RATE_WINDOW_MS = 60 * 60 * 1000;
const ANONYMOUS_RATE_LIMIT = 10;
const SIGNED_IN_RATE_LIMIT = 40;
const FILE_FIELD_NAME = 'file';

const LANGUAGE_SCHEMA = z.enum(DRAFT_LANGUAGES).optional();

const DRAFT_BODY_SCHEMA = z
  .object({
    language: LANGUAGE_SCHEMA,
    url: z.string().trim().min(1).max(2000).optional(),
    text: z.string().trim().min(20).max(50000).optional(),
  })
  .refine((body) => (body.url === undefined) !== (body.text === undefined), 'Send either a url or a text');

export interface AiModuleDependencies {
  service: AiService;
  auth: AuthMiddleware;
  maxFileBytes: number;
}

export const createAiModule = ({ service, auth, maxFileBytes }: AiModuleDependencies): ApiModule => {
  const router = Router();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxFileBytes, files: 1 } }).single(FILE_FIELD_NAME);
  const anonymousLimiter = createRateLimiter({ windowMs: RATE_WINDOW_MS, limit: ANONYMOUS_RATE_LIMIT });
  const signedInLimiter = createRateLimiter({
    windowMs: RATE_WINDOW_MS,
    limit: SIGNED_IN_RATE_LIMIT,
    keyGenerator: (req) => req.userId ?? 'unknown',
  });
  const limiter: RequestHandler = (req, res, next) => (req.userId ? signedInLimiter : anonymousLimiter)(req, res, next);

  router.post('/recipe-drafts', auth.optionalAuth, limiter, upload, async (req, res) => {
    if (req.file) {
      const fileLanguage = LANGUAGE_SCHEMA.safeParse(req.body?.language);
      if (!fileLanguage.success) {
        throw badRequest('The language must be en or fr', fileLanguage.error.issues);
      }
      res.json(await service.fromFile(req.file, fileLanguage.data));
      return;
    }

    const parsed = DRAFT_BODY_SCHEMA.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw badRequest('Send a url, a text or a file, and a language that is en or fr', parsed.error.issues);
    }
    const { url, text, language } = parsed.data;
    res.json(url ? await service.fromUrl(url, language) : await service.fromText(text as string, language));
  });

  return { path: '/ai', router };
};
