import type { Request, RequestHandler } from 'express';
import multer from 'multer';
import { badRequest, unsupportedMediaType } from '../errors/app_error.js';
import type { StoredImage } from './file_storage.js';

const IMAGE_FIELD_NAME = 'image';
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

const startsWith = (buffer: Buffer, signature: number[], offset = 0): boolean =>
  signature.every((byte, index) => buffer[offset + index] === byte);

const asciiAt = (buffer: Buffer, offset: number, length: number): string =>
  buffer.subarray(offset, offset + length).toString('ascii');

export const detectImageExtension = (buffer: Buffer): string | null => {
  if (startsWith(buffer, JPEG_SIGNATURE)) {
    return 'jpg';
  }
  if (startsWith(buffer, PNG_SIGNATURE)) {
    return 'png';
  }
  if (asciiAt(buffer, 0, 6) === 'GIF87a' || asciiAt(buffer, 0, 6) === 'GIF89a') {
    return 'gif';
  }
  if (asciiAt(buffer, 0, 4) === 'RIFF' && asciiAt(buffer, 8, 4) === 'WEBP') {
    return 'webp';
  }
  return null;
};

export const createImageUploadMiddleware = (maxBytes: number): RequestHandler =>
  multer({ storage: multer.memoryStorage(), limits: { fileSize: maxBytes, files: 1 } }).single(IMAGE_FIELD_NAME);

export const readUploadedImage = (req: Request): StoredImage => {
  if (!req.file) {
    throw badRequest(`An image file is required in the "${IMAGE_FIELD_NAME}" field`);
  }

  const extension = detectImageExtension(req.file.buffer);
  if (!extension) {
    throw unsupportedMediaType('Only JPEG, PNG, WebP and GIF images are accepted');
  }

  return { buffer: req.file.buffer, extension };
};
