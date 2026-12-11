import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createFrameExtractor, parseDurationSeconds, runCommand } from '../../src/modules/ai/sources/video_frame_extractor.js';
import type { CommandRunner } from '../../src/modules/ai/sources/video_frame_extractor.js';

const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

describe('parseDurationSeconds', () => {
  it('reads the ffmpeg duration line', () => {
    expect(parseDurationSeconds('  Duration: 00:01:30.50, start: 0.000000')).toBe(90.5);
    expect(parseDurationSeconds('  Duration: 01:00:00.00')).toBe(3600);
  });

  it('returns null without duration', () => {
    expect(parseDurationSeconds('nothing here')).toBeNull();
  });
});

describe('createFrameExtractor', () => {
  it('reports a missing ffmpeg binary', async () => {
    const extractor = createFrameExtractor({ ffmpegPath: '/nonexistent/ffmpeg' });
    await expect(extractor.extract(Buffer.from('video'))).rejects.toMatchObject({ status: 503 });
  });

  it('rejects files without duration', async () => {
    const run: CommandRunner = async () => ({ exitCode: 1, stdout: '', stderr: 'Invalid data' });
    await expect(createFrameExtractor({ ffmpegPath: 'ffmpeg', run }).extract(Buffer.from('video'))).rejects.toMatchObject({ status: 422 });
  });

  it('rejects when no frame was produced', async () => {
    const run: CommandRunner = async () => ({ exitCode: 0, stdout: '', stderr: 'Duration: 00:00:10.00' });
    await expect(createFrameExtractor({ ffmpegPath: 'ffmpeg', run }).extract(Buffer.from('video'))).rejects.toMatchObject({ status: 422 });
  });

  it('reads the frames written by ffmpeg', async () => {
    const calls: string[][] = [];
    const run: CommandRunner = async (_command, args) => {
      calls.push(args);
      if (args.includes('-vf')) {
        const pattern = args[args.length - 1] as string;
        writeFileSync(pattern.replace('%02d', '01'), 'one');
        writeFileSync(pattern.replace('%02d', '02'), 'two');
      }
      return { exitCode: 0, stdout: '', stderr: 'Duration: 00:00:16.00' };
    };
    const frames = await createFrameExtractor({ ffmpegPath: 'ffmpeg', run }).extract(Buffer.from('video'));
    expect(frames.map((frame) => frame.toString())).toEqual(['one', 'two']);
    expect(calls[1]?.join(' ')).toContain('fps=1/2.00');
  });

  it.skipIf(!hasFfmpeg)('extracts real frames with ffmpeg', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'soakaly-test-'));
    const path = join(directory, 'clip.mp4');
    execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=4:size=160x120:rate=10', '-pix_fmt', 'yuv420p', path]);
    const frames = await createFrameExtractor({ ffmpegPath: 'ffmpeg', run: runCommand }).extract(readFileSync(path));
    expect(frames.length).toBeGreaterThan(0);
    expect(frames[0]?.subarray(0, 2).toString('hex')).toBe('ffd8');
  }, 30000);
});
