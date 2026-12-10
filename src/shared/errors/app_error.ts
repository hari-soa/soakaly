export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message: string, details?: unknown): AppError =>
  new AppError(400, 'BAD_REQUEST', message, details);

export const unauthorized = (message = 'Authentication required'): AppError =>
  new AppError(401, 'UNAUTHORIZED', message);

export const forbidden = (message = 'You are not allowed to do this'): AppError =>
  new AppError(403, 'FORBIDDEN', message);

export const notFound = (message = 'Resource not found', details?: unknown): AppError =>
  new AppError(404, 'NOT_FOUND', message, details);

export const conflict = (message: string): AppError => new AppError(409, 'CONFLICT', message);

export const payloadTooLarge = (message = 'Payload too large'): AppError =>
  new AppError(413, 'PAYLOAD_TOO_LARGE', message);

export const unsupportedMediaType = (message: string): AppError =>
  new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', message);

export const unprocessable = (message: string, details?: unknown): AppError =>
  new AppError(422, 'UNPROCESSABLE', message, details);

export const tooManyRequests = (message = 'Too many requests, try again later'): AppError =>
  new AppError(429, 'TOO_MANY_REQUESTS', message);

export const badGateway =(message: string): AppError => new AppError(502, 'BAD_GATEWAY', message);

export const serviceUnavailable = (message: string): AppError =>
  new AppError(503, 'SERVICE_UNAVAILABLE', message);
