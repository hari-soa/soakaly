import { describe, expect, it } from 'vitest';
import { readUploadedFile } from '../../src/modules/ai/sources/file_reader.js';
import type { AudioTranscriber } from '../../src/modules/ai/sources/audio_transcriber.js';
import type { FrameExtractor } from '../../src/modules/ai/sources/video_frame_extractor.js';
import { JPEG_IMAGE, PNG_IMAGE } from '../support/image_fixtures.js';

const FRAME = Buffer.from('frame');

const frames: FrameExtractor = { extract: async () => [FRAME, FRAME] };
const silent: AudioTranscriber = { transcribe: async () => '' };
const speaking: AudioTranscriber = { transcribe: async () => 'Mix the flour with the eggs.' };

const file = (buffer: Buffer, mimetype: string, originalname: string) => ({ buffer, mimetype, originalname });

describe('readUploadedFile', () => {
  it('turns an image into an image source', async () => {
    const sources = await readUploadedFile(file(PNG_IMAGE, 'application/octet-stream', 'dish'), frames, silent);
    expect(sources).toEqual([{ kind: 'image', mimeType: 'image/png', base64: PNG_IMAGE.toString('base64') }]);
  });

  it('detects jpeg by content, not by name', async () => {
    const sources = await readUploadedFile(file(JPEG_IMAGE, 'text/plain', 'dish.txt'), frames, silent);
    expect(sources[0]).toMatchObject({ kind: 'image', mimeType: 'image/jpeg' });
  });

  it('rejects images over 5 MB', async () => {
    const big = Buffer.concat([PNG_IMAGE, Buffer.alloc(5 * 1024 * 1024)]);
    await expect(readUploadedFile(file(big, 'image/png', 'big.png'), frames, silent)).rejects.toMatchObject({ status: 413 });
  });

  it('reads text files', async () => {
    const text = 'Mix 200 g of flour with two eggs and bake.';
    const sources = await readUploadedFile(file(Buffer.from(text), 'text/plain', 'recipe.txt'), frames, silent);
    expect(sources).toEqual([{ kind: 'text', text }]);
  });

  it('reads markdown by extension', async () => {
    const text = '# Soup\n\nBoil the vegetables for twenty minutes.';
    const sources = await readUploadedFile(file(Buffer.from(text), 'application/octet-stream', 'soup.md'), frames, silent);
    expect(sources[0]).toMatchObject({ kind: 'text' });
  });

  it('rejects tiny text files', async () => {
    await expect(readUploadedFile(file(Buffer.from('hi'), 'text/plain', 'a.txt'), frames, silent)).rejects.toMatchObject({ status: 422 });
  });

  it('turns a video into frames', async () => {
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(16)]);
    const sources = await readUploadedFile(file(mp4, 'application/octet-stream', 'clip'), frames, silent);
    expect(sources).toHaveLength(2);
    expect(sources[0]).toEqual({ kind: 'image', mimeType: 'image/jpeg', base64: FRAME.toString('base64') });
  });

  it('adds the transcript of the sound before the frames of a video', async () => {
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(16)]);
    const sources = await readUploadedFile(file(mp4, 'application/octet-stream', 'clip'), frames, speaking);
    expect(sources).toHaveLength(3);
    expect(sources[0]).toEqual({ kind: 'text', text: 'Transcript of the sound of the video:\nMix the flour with the eggs.' });
    expect(sources[1]).toMatchObject({ kind: 'image' });
  });

  it('rejects unsupported files', async () => {
    const binary = Buffer.from([1, 2, 3, 0, 4, 5]);
    await expect(readUploadedFile(file(binary, 'application/pdf', 'a.pdf'), frames, silent)).rejects.toMatchObject({ status: 415 });
  });
});
