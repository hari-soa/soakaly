import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FetchFunction } from '../ai_types.js';
import { runCommand } from './video_frame_extractor.js';
import type { CommandRunner } from './video_frame_extractor.js';

const ENDPOINT = 'https://api.openai.com/v1/audio/transcriptions';
const MAX_AUDIO_SECONDS = 1200;
const AUDIO_BITRATE = '32k';
const AUDIO_SAMPLE_RATE = '16000';
const MAX_AUDIO_BYTES = 24 * 1024 * 1024;
const MAX_TRANSCRIPT_LENGTH = 20000;
const REQUEST_TIMEOUT_MS = 120000;

export interface AudioTranscriber {
  transcribe: (video: Buffer) => Promise<string>;
}

export interface AudioTranscriberSettings {
  apiKey: string;
  model: string;
  ffmpegPath: string;
  run?: CommandRunner;
  fetchImpl?: FetchFunction;
}

export const disabledTranscriber: AudioTranscriber = { transcribe: async () => '' };

const extractAudio = async (video: Buffer, ffmpegPath: string, run: CommandRunner): Promise<Buffer | null> => {
  const directory = await mkdtemp(join(tmpdir(), 'soakaly-sound-'));
  const inputPath = join(directory, 'input');
  const outputPath = join(directory, 'sound.mp3');

  try {
    await writeFile(inputPath, video);
    const result = await run(ffmpegPath, [
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      inputPath,
      '-vn',
      '-ac',
      '1',
      '-ar',
      AUDIO_SAMPLE_RATE,
      '-b:a',
      AUDIO_BITRATE,
      '-t',
      String(MAX_AUDIO_SECONDS),
      outputPath,
    ]);
    if (result.exitCode !== 0) {
      return null;
    }
    const audio = await readFile(outputPath);
    return audio.length > 0 && audio.length <= MAX_AUDIO_BYTES ? audio : null;
  } catch {
    return null;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};

export const createAudioTranscriber = ({ apiKey, model, ffmpegPath, run = runCommand, fetchImpl = fetch }: AudioTranscriberSettings): AudioTranscriber => {
  if (!apiKey) {
    return disabledTranscriber;
  }

  const transcribe = async (video: Buffer) => {
    const audio = await extractAudio(video, ffmpegPath, run);
    if (!audio) {
      return '';
    }

    const form = new FormData();
    form.append('model', model);
    form.append('response_format', 'text');
    form.append('file', new Blob([new Uint8Array(audio)], { type: 'audio/mpeg' }), 'sound.mp3');

    try {
      const response = await fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}` },
        body: form,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) {
        return '';
      }
      return (await response.text()).replace(/\s+/g, ' ').trim().slice(0, MAX_TRANSCRIPT_LENGTH);
    } catch {
      return '';
    }
  };

  return { transcribe };
};
