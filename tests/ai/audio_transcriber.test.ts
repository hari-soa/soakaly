import { writeFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { createAudioTranscriber, disabledTranscriber } from '../../src/modules/ai/sources/audio_transcriber.js';
import type { CommandRunner } from '../../src/modules/ai/sources/video_frame_extractor.js';

const VIDEO = Buffer.from('video bytes');
const AUDIO = Buffer.from('audio bytes');

const writingRunner =
  (exitCode = 0, audio: Buffer = AUDIO): CommandRunner =>
  async (_command, args) => {
    if (exitCode === 0) {
      await writeFile(args[args.length - 1] as string, audio);
    }
    return { exitCode, stdout: '', stderr: '' };
  };

const speech = (text: string, status = 200) => async () => new Response(text, { status });

describe('createAudioTranscriber', () => {
  it('is disabled without a key', async () => {
    const transcriber = createAudioTranscriber({ apiKey: '', model: 'whisper-1', ffmpegPath: 'ffmpeg' });

    expect(transcriber).toBe(disabledTranscriber);
    expect(await transcriber.transcribe(VIDEO)).toBe('');
  });

  it('sends the extracted sound and returns the cleaned transcript', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const transcriber = createAudioTranscriber({
      apiKey: 'speech-key',
      model: 'whisper-1',
      ffmpegPath: 'ffmpeg',
      run: writingRunner(),
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return new Response('  Mix the flour\n\nwith the eggs.  ');
      },
    });

    expect(await transcriber.transcribe(VIDEO)).toBe('Mix the flour with the eggs.');
    expect(calls[0]?.url).toBe('https://api.openai.com/v1/audio/transcriptions');
    expect((calls[0]?.init?.headers as Record<string, string>).authorization).toBe('Bearer speech-key');
    const form = calls[0]?.init?.body as FormData;
    expect(form.get('model')).toBe('whisper-1');
    expect(form.get('response_format')).toBe('text');
    expect(form.get('file')).toBeInstanceOf(Blob);
  });

  it('returns nothing when the video has no sound', async () => {
    let called = false;
    const transcriber = createAudioTranscriber({
      apiKey: 'speech-key',
      model: 'whisper-1',
      ffmpegPath: 'ffmpeg',
      run: writingRunner(1),
      fetchImpl: async () => {
        called = true;
        return new Response('x');
      },
    });

    expect(await transcriber.transcribe(VIDEO)).toBe('');
    expect(called).toBe(false);
  });

  it('returns nothing when the sound is empty', async () => {
    const transcriber = createAudioTranscriber({
      apiKey: 'speech-key',
      model: 'whisper-1',
      ffmpegPath: 'ffmpeg',
      run: writingRunner(0, Buffer.alloc(0)),
      fetchImpl: speech('text'),
    });

    expect(await transcriber.transcribe(VIDEO)).toBe('');
  });

  it('keeps going when the speech service fails', async () => {
    const failing = createAudioTranscriber({ apiKey: 'k', model: 'm', ffmpegPath: 'ffmpeg', run: writingRunner(), fetchImpl: speech('no', 500) });
    const unreachable = createAudioTranscriber({
      apiKey: 'k',
      model: 'm',
      ffmpegPath: 'ffmpeg',
      run: writingRunner(),
      fetchImpl: async () => {
        throw new Error('offline');
      },
    });

    expect(await failing.transcribe(VIDEO)).toBe('');
    expect(await unreachable.transcribe(VIDEO)).toBe('');
  });

  it('returns nothing when ffmpeg is missing', async () => {
    const transcriber = createAudioTranscriber({
      apiKey: 'k',
      model: 'm',
      ffmpegPath: 'ffmpeg',
      run: async () => {
        throw Object.assign(new Error('spawn ffmpeg ENOENT'), { code: 'ENOENT' });
      },
      fetchImpl: speech('text'),
    });

    expect(await transcriber.transcribe(VIDEO)).toBe('');
  });
});
