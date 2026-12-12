import { badRequest, serviceUnavailable } from '../../shared/errors/app_error.js';
import type { CategoryRepository } from '../categories/category_repository.js';
import type { RecipeContent } from '../recipes/recipe_types.js';
import type { AiProvider, AiSource, DraftLanguage, UploadedFile } from './ai_types.js';
import { normalizeDraft } from './recipe_draft.js';
import { buildSystemPrompt } from './recipe_prompt.js';
import { readUploadedFile } from './sources/file_reader.js';
import type { SafeHttpClient } from './sources/safe_http_client.js';
import type { AudioTranscriber } from './sources/audio_transcriber.js';
import type { FrameExtractor } from './sources/video_frame_extractor.js';
import { readWebPage } from './sources/web_page_reader.js';
import { extractYoutubeVideoId, readYoutubeVideo } from './sources/youtube_reader.js';

export interface AiService {
  fromUrl: (url: string, language?: DraftLanguage) => Promise<RecipeContent>;
  fromText: (text: string, language?: DraftLanguage) => Promise<RecipeContent>;
  fromFile: (file: UploadedFile, language?: DraftLanguage) => Promise<RecipeContent>;
}

export interface AiServiceDependencies {
  provider: AiProvider | null;
  categories: CategoryRepository;
  httpClient: SafeHttpClient;
  frames: FrameExtractor;
  sound: AudioTranscriber;
}

export const createAiService = ({ provider, categories, httpClient, frames, sound }: AiServiceDependencies): AiService => {
  const requireProvider = (): AiProvider => {
    if (!provider) {
      throw serviceUnavailable('AI recipe import is not configured');
    }
    return provider;
  };

  const writeDraft = async (sources: AiSource[], sourceUrl: string | null, language: DraftLanguage | undefined) => {
    const activeProvider = requireProvider();
    const slugs = (await categories.list()).map((category) => category.slug);
    const raw = await activeProvider.generate({ system: buildSystemPrompt(slugs, language), sources });
    return normalizeDraft(raw, slugs, sourceUrl);
  };

  const fromUrl: AiService['fromUrl'] = async (rawUrl, language) => {
    requireProvider();

    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw badRequest('The link is not a valid url');
    }

    const videoId = extractYoutubeVideoId(url);
    const text = videoId ? await readYoutubeVideo(httpClient, videoId) : await readWebPage(httpClient, url.href);
    return writeDraft([{ kind: 'text', text }], url.href, language);
  };

  const fromText: AiService['fromText'] = async (text, language) => writeDraft([{ kind: 'text', text }], null, language);

  const fromFile: AiService['fromFile'] = async (file, language) => {
    requireProvider();
    return writeDraft(await readUploadedFile(file, frames, sound), null, language);
  };

  return { fromUrl, fromText, fromFile };
};
