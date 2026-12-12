import { payloadTooLarge, unprocessable, unsupportedMediaType } from '../../../shared/errors/app_error.js';
import { detectImageExtension } from '../../../shared/storage/image_upload.js';
import type { AiSource, UploadedFile } from '../ai_types.js';
import type { AudioTranscriber } from './audio_transcriber.js';
import type { FrameExtractor } from './video_frame_extractor.js';

const SPOKEN_INTRO = 'Transcript of the sound of the video:';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_TEXT_LENGTH = 50000;
const MIN_TEXT_LENGTH = 20;
const TEXT_EXTENSIONS = ['.txt', '.md', '.markdown'];
const VIDEO_EXTENSIONS = ['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi'];

const IMAGE_MIME_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
};

const hasExtension = (name: string, extensions: string[]): boolean => extensions.some((extension) => name.toLowerCase().endsWith(extension));

export const looksLikeVideo = (file: UploadedFile): boolean => {
  const { buffer, mimetype, originalname } = file;
  const isIsoMedia = buffer.subarray(4, 8).toString('ascii') === 'ftyp';
  const isMatroska = buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  const isAvi = buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 11).toString('ascii') === 'AVI';
  return isIsoMedia || isMatroska || isAvi || (mimetype.startsWith('video/') && hasExtension(originalname, VIDEO_EXTENSIONS));
};

export const looksLikeText = (file: UploadedFile): boolean => {
  const hasTextHint = file.mimetype.startsWith('text/') || hasExtension(file.originalname, TEXT_EXTENSIONS);
  return hasTextHint && !file.buffer.includes(0);
};

export const readUploadedFile = async (file: UploadedFile, frames: FrameExtractor, sound: AudioTranscriber): Promise<AiSource[]> => {
  const imageExtension = detectImageExtension(file.buffer);
  if (imageExtension) {
    if (file.buffer.length > MAX_IMAGE_BYTES) {
      throw payloadTooLarge('Images larger than 5 MB cannot be analyzed');
    }
    return [{ kind: 'image', mimeType: IMAGE_MIME_TYPES[imageExtension] as string, base64: file.buffer.toString('base64') }];
  }

  if (looksLikeVideo(file)) {
    const pictures = await frames.extract(file.buffer);
    const spoken = await sound.transcribe(file.buffer);
    const images: AiSource[] = pictures.map((picture) => ({ kind: 'image', mimeType: 'image/jpeg', base64: picture.toString('base64') }));
    return spoken ? [{ kind: 'text', text: `${SPOKEN_INTRO}\n${spoken}` }, ...images] : images;
  }

  if (looksLikeText(file)) {
    const text = file.buffer.toString('utf8').trim().slice(0, MAX_TEXT_LENGTH);
    if (text.length < MIN_TEXT_LENGTH) {
      throw unprocessable('This text file is too short to contain a recipe');
    }
    return [{ kind: 'text', text }];
  }

  throw unsupportedMediaType('Send an image, a text file or a video');
};
