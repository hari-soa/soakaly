import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorHandler } from '../../src/shared/middleware/error_handler.js';
import { createImageUploadMiddleware, detectImageExtension, readUploadedImage } from '../../src/shared/storage/image_upload.js';
import { GIF_IMAGE, JPEG_IMAGE, PNG_IMAGE, TEXT_FILE, WEBP_IMAGE } from '../support/image_fixtures.js';

const buildApp = (maxBytes = 1024) => {
  const app = express();
  app.post('/upload', createImageUploadMiddleware(maxBytes), (req, res) => {
    const image = readUploadedImage(req);
    res.json({ extension: image.extension, size: image.buffer.length });
  });
  app.use(errorHandler);
  return app;
};

describe('detectImageExtension', () => {
  it('recognizes the supported formats from their signature', () => {
    expect(detectImageExtension(JPEG_IMAGE)).toBe('jpg');
    expect(detectImageExtension(PNG_IMAGE)).toBe('png');
    expect(detectImageExtension(GIF_IMAGE)).toBe('gif');
    expect(detectImageExtension(WEBP_IMAGE)).toBe('webp');
  });

  it('refuses anything else', () => {
    expect(detectImageExtension(TEXT_FILE)).toBeNull();
    expect(detectImageExtension(Buffer.alloc(0))).toBeNull();
  });
});

describe('image upload', () => {
  it('accepts an image whatever its declared name or type', async () => {
    const response = await request(buildApp())
      .post('/upload')
      .attach('image', PNG_IMAGE, { filename: 'poster.txt', contentType: 'text/plain' });

    expect(response.status).toBe(200);
    expect(response.body.extension).toBe('png');
  });

  it('refuses a file that is not an image even when it claims to be one', async () => {
    const response = await request(buildApp())
      .post('/upload')
      .attach('image', TEXT_FILE, { filename: 'poster.png', contentType: 'image/png' });

    expect(response.status).toBe(415);
  });

  it('refuses a request without file', async () => {
    const response = await request(buildApp()).post('/upload').field('other', 'value');

    expect(response.status).toBe(400);
  });

  it('refuses a file over the size limit', async () => {
    const response = await request(buildApp(16)).post('/upload').attach('image', Buffer.concat([JPEG_IMAGE, Buffer.alloc(64)]), 'big.jpg');

    expect(response.status).toBe(413);
  });
});
