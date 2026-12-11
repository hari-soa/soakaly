import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serviceUnavailable, unprocessable } from '../../../shared/errors/app_error.js';

const MAX_FRAMES = 8;
const FRAME_WIDTH = 768;
const COMMAND_TIMEOUT_MS = 60000;
const COMMAND_OUTPUT_LIMIT = 10 * 1024 * 1024;
const DURATION_PATTERN = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/;

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export type CommandRunner = (command: string, args: string[]) => Promise<CommandResult>;

export interface FrameExtractor {
  extract: (video: Buffer) => Promise<Buffer[]>;
}

export interface FrameExtractorSettings {
  ffmpegPath: string;
  run?: CommandRunner;
  maxFrames?: number;
}

export const runCommand: CommandRunner = (command, args) =>
  new Promise((resolve, reject) => {
    execFile(command, args, { timeout: COMMAND_TIMEOUT_MS, maxBuffer: COMMAND_OUTPUT_LIMIT }, (error, stdout, stderr) => {
      if (error && (error as NodeJS.ErrnoException).code === 'ENOENT') {
        reject(error);
        return;
      }
      const exitCode = error ? (typeof error.code === 'number' ? error.code : 1) : 0;
      resolve({ exitCode, stdout, stderr });
    });
  });

export const parseDurationSeconds = (output: string): number | null => {
  const match = DURATION_PATTERN.exec(output);
  if (!match) {
    return null;
  }
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
};

export const createFrameExtractor = ({ ffmpegPath, run = runCommand, maxFrames = MAX_FRAMES }: FrameExtractorSettings): FrameExtractor => {
  const extract = async (video: Buffer) => {
    const directory = await mkdtemp(join(tmpdir(), 'soakaly-video-'));
    const inputPath = join(directory, 'input');

    try {
      await writeFile(inputPath, video);

      const probe = await run(ffmpegPath, ['-hide_banner', '-i', inputPath]);
      const duration = parseDurationSeconds(`${probe.stderr}${probe.stdout}`);
      if (duration === null) {
        throw unprocessable('The video could not be read');
      }

      const interval = Math.max(duration / maxFrames, 1);
      const result = await run(ffmpegPath, [
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        inputPath,
        '-vf',
        `fps=1/${interval.toFixed(2)},scale=${FRAME_WIDTH}:-2`,
        '-frames:v',
        String(maxFrames),
        '-q:v',
        '5',
        join(directory, 'frame_%02d.jpg'),
      ]);

      const frameNames = (await readdir(directory)).filter((name) => name.startsWith('frame_')).sort();
      if (result.exitCode !== 0 && frameNames.length === 0) {
        throw unprocessable('The video could not be read');
      }
      if (frameNames.length === 0) {
        throw unprocessable('No picture could be taken from this video');
      }
      return await Promise.all(frameNames.map((name) => readFile(join(directory, name))));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT' && (error as { syscall?: string }).syscall?.startsWith('spawn')) {
        throw serviceUnavailable('Video analysis needs ffmpeg installed on the server');
      }
      throw error;
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  };

  return { extract };
};
