import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { AppError } from '../errors/app_error.js';

interface ErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

const buildBody = (code: string, message: string, details?: unknown): ErrorBody => ({
  error: details === undefined ? { code, message } : { code, message, details },
});

const hasBodyParserType = (error: unknown): error is { type: string } =>
  typeof error === 'object' && error !== null && 'type' in error && typeof error.type === 'string';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json(buildBody('NOT_FOUND', 'Route not found'));
};

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (error instanceof AppError) {
    res.status(error.status).json(buildBody(error.code, error.message, error.details));
    return;
  }

  if (error instanceof ZodError) {
    const issues = error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    res.status(400).json(buildBody('VALIDATION_ERROR', 'Request validation failed', issues));
    return;
  }

  if (error instanceof multer.MulterError) {
    const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    const code = error.code === 'LIMIT_FILE_SIZE' ? 'PAYLOAD_TOO_LARGE' : 'BAD_REQUEST';
    res.status(status).json(buildBody(code, error.message));
    return;
  }

  if (hasBodyParserType(error) && error.type === 'entity.parse.failed') {
    res.status(400).json(buildBody('BAD_REQUEST', 'Malformed JSON body'));
    return;
  }

  if (hasBodyParserType(error) && error.type === 'entity.too.large') {
    res.status(413).json(buildBody('PAYLOAD_TOO_LARGE', 'Request body too large'));
    return;
  }

  console.error(error);
  res.status(500).json(buildBody('INTERNAL_ERROR', 'Unexpected server error'));
};
