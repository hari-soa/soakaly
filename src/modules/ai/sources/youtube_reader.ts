import { unprocessable } from '../../../shared/errors/app_error.js';
import { decodeBody } from './safe_http_client.js';
import type { SafeHttpClient } from './safe_http_client.js';

const VIDEO_ID_PATTERN = /^[\w-]{11}$/;
const PLAYER_RESPONSE_MARKER = 'ytInitialPlayerResponse = ';
const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com']);
const MAX_TEXT_LENGTH = 20000;

interface CaptionTrack {
  baseUrl?: string;
  kind?: string;
}

interface PlayerResponse {
  videoDetails?: { title?: string; author?: string; shortDescription?: string };
  captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: CaptionTrack[] } };
}

export const extractYoutubeVideoId = (url: URL): string | null => {
  const segments = url.pathname.split('/').filter(Boolean);
  const candidate =
    url.hostname === 'youtu.be'
      ? segments[0]
      : YOUTUBE_HOSTS.has(url.hostname)
        ? url.pathname === '/watch'
          ? url.searchParams.get('v')
          : ['shorts', 'embed', 'live'].includes(segments[0] ?? '')
            ? segments[1]
            : null
        : null;
  return candidate && VIDEO_ID_PATTERN.test(candidate) ? candidate : null;
};

export const extractJsonObject = (source: string, marker: string): unknown => {
  const markerIndex = source.indexOf(marker);
  if (markerIndex === -1) {
    return null;
  }

  const start = source.indexOf('{', markerIndex + marker.length);
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < source.length && start !== -1; index += 1) {
    const character = source[index];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (character === '\\') {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }
    if (character === '"') {
      inString = true;
    } else if (character === '{') {
      depth += 1;
    } else if (character === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(start, index + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
};

const isYoutubeCaptionUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'youtube.com' || url.hostname.endsWith('.youtube.com'));
  } catch {
    return false;
  }
};

const pickCaptionTrack = (tracks: CaptionTrack[]): CaptionTrack | undefined =>
  tracks.find((track) => track.kind !== 'asr' && track.baseUrl) ?? tracks.find((track) => track.baseUrl);

const readTranscript = async (client: SafeHttpClient, track: CaptionTrack | undefined): Promise<string> => {
  if (!track?.baseUrl || !isYoutubeCaptionUrl(track.baseUrl)) {
    return '';
  }

  try {
    const response = await client.get(`${track.baseUrl}&fmt=json3`);
    const payload = JSON.parse(decodeBody(response)) as { events?: Array<{ segs?: Array<{ utf8?: string }> }> };
    return (payload.events ?? [])
      .flatMap((event) => event.segs?.map((segment) => segment.utf8 ?? '') ?? [])
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  } catch {
    return '';
  }
};

export const readYoutubeVideo = async (client: SafeHttpClient, videoId: string): Promise<string> => {
  let player: PlayerResponse | null = null;
  try {
    const response = await client.get(`https://www.youtube.com/watch?v=${videoId}&hl=en`);
    player = extractJsonObject(decodeBody(response), PLAYER_RESPONSE_MARKER) as PlayerResponse | null;
  } catch {
    player = null;
  }

  const details = player?.videoDetails;
  const transcript = await readTranscript(client, pickCaptionTrack(player?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []));
  const description = details?.shortDescription?.trim() ?? '';

  if (!details?.title || (!description && !transcript)) {
    throw unprocessable('This video could not be read. Paste its description or its steps as text instead.');
  }

  return [
    `YouTube video: ${details.title}`,
    details.author ? `Channel: ${details.author}` : '',
    description ? `Description:\n${description}` : '',
    transcript ? `Transcript:\n${transcript}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, MAX_TEXT_LENGTH);
};
