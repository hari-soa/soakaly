import type { Request, RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { tooManyRequests } from '../errors/app_error.js';

export interface RateLimitSettings {
  windowMs: number;
  limit: number;
  keyGenerator?: (req: Request) => string;
}

export const createRateLimiter = ({ windowMs, limit, keyGenerator }: RateLimitSettings): RequestHandler =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    handler: (_req, _res, next) => {
      next(tooManyRequests());
    },
  });
