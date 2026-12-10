import type { Request, RequestHandler } from 'express';
import { unauthorized } from '../errors/app_error.js';
import './auth_types.js';
import type { TokenService } from './token_service.js';

const BEARER_PREFIX = 'Bearer ';

export interface AuthMiddleware {
  requireAuth: RequestHandler;
  optionalAuth: RequestHandler;
}

export interface AuthMiddlewareDependencies {
  tokens: TokenService;
  userExists: (userId: string) => Promise<boolean>;
}

const readBearerToken = (header: string | undefined): string | null =>
  header?.startsWith(BEARER_PREFIX) ? header.slice(BEARER_PREFIX.length).trim() || null : null;

export const getAuthenticatedUserId = (req: Request): string => {
  if (!req.userId) {
    throw unauthorized();
  }
  return req.userId;
};

export const createAuthMiddleware = ({ tokens, userExists }: AuthMiddlewareDependencies): AuthMiddleware => {
  const resolveUserId = async (req: Request): Promise<string | null> => {
    const token = readBearerToken(req.header('authorization'));
    if (!token) {
      return null;
    }

    try {
      const userId = await tokens.verifyAccessToken(token);
      return (await userExists(userId)) ? userId : null;
    } catch {
      return null;
    }
  };

  const requireAuth: RequestHandler = async (req, _res, next) => {
    const userId = await resolveUserId(req);
    if (!userId) {
      throw unauthorized();
    }
    req.userId = userId;
    next();
  };

  const optionalAuth: RequestHandler = async (req, _res, next) => {
    const userId = await resolveUserId(req);
    if (userId) {
      req.userId = userId;
    }
    next();
  };

  return { requireAuth, optionalAuth };
};
