import { badRequest, serviceUnavailable } from '../../shared/errors/app_error.js';
import type { CategoryRepository } from '../categories/category_repository.js';
import type { RecipeContent } from '../recipes/recipe_types.js';
import type { AiProvider, AiSource, UploadedFile } from './ai_types.js';
import { normalizeDraft } from './recipe_draft.js';
import { buildSystemPrompt } from './recipe_prompt.js';
import { readUploadedFile } from './sources/file_reader.js';
import type { SafeHttpClient } from './sources/safe_http_client.js';
import type { FrameExtractor } from './sources/video_frame_extractor.js';
import { readWebPage } from './sources/web_page_reader.js';
import { extractYoutubeVideoId, readYoutubeVideo } from './sources/youtube_reader.js';

export interface AiService {
  fromUrl: (url: string) => Promise<RecipeContent>;
  fromText: (text: string) => Promise<RecipeContent>;
  fromFile: (file: UploadedFile) => Promise<RecipeContent>;
}

export interface AiServiceDependencies {
  provider: AiProvider | null;
  categories: CategoryRepository;
  httpClient: SafeHttpClient;
  frames: FrameExtractor;
}

export const createAiService = ({ provider, categories, httpClient, frames }: AiServiceDependencies): AiService => {
  const requireProvider = (): AiProvider => {
    if (!provider) {
      throw serviceUnavailable('AI recipe import is not configured');
    }
    return provider;
  };

  const writeDraft = async (sources: AiSource[], sourceUrl: string | null) => {
    const activeProvider = requireProvider();
    const slugs = (await categories.list()).map((category) => category.slug);
    const raw = await activeProvider.generate({ system: buildSystemPrompt(slugs), sources });
    return normalizeDraft(raw, slugs, sourceUrl);
  };

  const fromUrl: AiService['fromUrl'] = async (rawUrl) => {
    requireProvider();

    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw badRequest('The link is not a valid url');
    }

    const videoId = extractYoutubeVideoId(url);
    const text = videoId ? await readYoutubeVideo(httpClient, videoId) : await readWebPage(httpClient, url.href);
    return writeDraft([{ kind: 'text', text }], url.href);
  };

  const fromText: AiService['fromText'] = async (text) => writeDraft([{ kind: 'text', text }], null);

  const fromFile: AiService['fromFile'] = async (file) => {
    requireProvider();
    return writeDraft(await readUploadedFile(file, frames), null);
  };

  return { fromUrl, fromText, fromFile };
};
