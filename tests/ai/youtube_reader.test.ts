import { describe, expect, it } from 'vitest';
import type { SafeHttpClient } from '../../src/modules/ai/sources/safe_http_client.js';
import { extractJsonObject, extractYoutubeVideoId, readYoutubeVideo } from '../../src/modules/ai/sources/youtube_reader.js';

const VIDEO_ID = 'dQw4w9WgXcQ';

describe('extractYoutubeVideoId', () => {
  it.each([
    [`https://www.youtube.com/watch?v=${VIDEO_ID}`],
    [`https://youtube.com/watch?v=${VIDEO_ID}&t=3s`],
    [`https://m.youtube.com/watch?v=${VIDEO_ID}`],
    [`https://youtu.be/${VIDEO_ID}`],
    [`https://www.youtube.com/shorts/${VIDEO_ID}`],
    [`https://www.youtube.com/embed/${VIDEO_ID}`],
    [`https://www.youtube.com/live/${VIDEO_ID}`],
  ])('reads %s', (link) => {
    expect(extractYoutubeVideoId(new URL(link))).toBe(VIDEO_ID);
  });

  it.each([['https://example.test/watch?v=dQw4w9WgXcQ'], ['https://www.youtube.com/watch?v=short'], ['https://www.youtube.com/'], ['https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ']])(
    'ignores %s',
    (link) => {
      expect(extractYoutubeVideoId(new URL(link))).toBeNull();
    },
  );
});

describe('extractJsonObject', () => {
  it('reads a balanced object with braces inside strings', () => {
    const source = 'var a = {"x": "}{\\"}", "y": {"z": 1}}; var b = {};';
    expect(extractJsonObject(source, 'var a = ')).toEqual({ x: '}{"}', y: { z: 1 } });
  });

  it('returns null without marker or on broken json', () => {
    expect(extractJsonObject('nothing', 'marker')).toBeNull();
    expect(extractJsonObject('marker = {"a": ', 'marker = ')).toBeNull();
  });
});

const buildWatchPage = (player: unknown) => `<script>var ytInitialPlayerResponse = ${JSON.stringify(player)};var other = 1;</script>`;

const clientFor = (routes: Record<string, string>): SafeHttpClient => ({
  get: async (url) => {
    const entry = Object.entries(routes).find(([prefix]) => url.startsWith(prefix));
    if (!entry) {
      throw new Error(`unexpected request ${url}`);
    }
    return { status: 200, contentType: 'text/html', body: Buffer.from(entry[1]), finalUrl: new URL(url) };
  },
});

describe('readYoutubeVideo', () => {
  it('combines title, description and transcript', async () => {
    const player = {
      videoDetails: { title: 'Easy pancakes', author: 'Chef Anna', shortDescription: 'Flour, eggs and milk.' },
      captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: 'https://www.youtube.com/api/timedtext?v=x', kind: 'asr' }] } },
    };
    const transcript = JSON.stringify({ events: [{ segs: [{ utf8: 'Mix the' }, { utf8: 'flour' }] }, { segs: [{ utf8: 'and bake' }] }] });
    const client = clientFor({
      'https://www.youtube.com/watch': buildWatchPage(player),
      'https://www.youtube.com/api/timedtext': transcript,
    });
    const text = await readYoutubeVideo(client, VIDEO_ID);
    expect(text).toContain('Easy pancakes');
    expect(text).toContain('Chef Anna');
    expect(text).toContain('Flour, eggs and milk.');
    expect(text).toContain('Mix the flour and bake');
  });

  it('works with the description only', async () => {
    const player = { videoDetails: { title: 'Soup', shortDescription: 'Boil the vegetables.' } };
    const text = await readYoutubeVideo(clientFor({ 'https://www.youtube.com/watch': buildWatchPage(player) }), VIDEO_ID);
    expect(text).toContain('Boil the vegetables.');
  });

  it('ignores caption tracks hosted outside youtube', async () => {
    const player = {
      videoDetails: { title: 'Soup', shortDescription: 'Boil.' },
      captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ baseUrl: 'https://evil.test/captions' }] } },
    };
    const text = await readYoutubeVideo(clientFor({ 'https://www.youtube.com/watch': buildWatchPage(player) }), VIDEO_ID);
    expect(text).not.toContain('Transcript');
  });

  it('fails when nothing can be read', async () => {
    const failing: SafeHttpClient = {
      get: async () => {
        throw new Error('network');
      },
    };
    await expect(readYoutubeVideo(failing, VIDEO_ID)).rejects.toMatchObject({ status: 422 });
  });
});
