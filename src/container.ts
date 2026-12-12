import type { ApiModule } from './app.js';
import type { AppConfig } from './config/env.js';
import type { Database } from './db/pool.js';
import { createAiModule } from './modules/ai/ai_module.js';
import { createAiService } from './modules/ai/ai_service.js';
import type { AiProvider } from './modules/ai/ai_types.js';
import { createAiProvider } from './modules/ai/providers/provider_factory.js';
import { createSafeHttpClient } from './modules/ai/sources/safe_http_client.js';
import type { SafeHttpClient } from './modules/ai/sources/safe_http_client.js';
import { createAudioTranscriber } from './modules/ai/sources/audio_transcriber.js';
import type { AudioTranscriber } from './modules/ai/sources/audio_transcriber.js';
import { createFrameExtractor } from './modules/ai/sources/video_frame_extractor.js';
import type { FrameExtractor } from './modules/ai/sources/video_frame_extractor.js';
import { createAccountModule } from './modules/account/account_module.js';
import { createAccountService } from './modules/account/account_service.js';
import { createAuthModule } from './modules/auth/auth_module.js';
import { createAuthService } from './modules/auth/auth_service.js';
import { createAppleVerifier, createGoogleVerifier } from './modules/auth/identity_verifier.js';
import type { IdentityVerifier } from './modules/auth/identity_verifier.js';
import { createCategoryModule } from './modules/categories/category_module.js';
import { createCategoryRepository } from './modules/categories/category_repository.js';
import { createFollowRepository } from './modules/follows/follow_repository.js';
import { createProfileModule } from './modules/profiles/profile_module.js';
import { createProfileService } from './modules/profiles/profile_service.js';
import { createRecipeModule } from './modules/recipes/recipe_module.js';
import { createRecipeRepository } from './modules/recipes/recipe_repository.js';
import { createRecipeService } from './modules/recipes/recipe_service.js';
import { createSearchModule } from './modules/search/search_module.js';
import { createSearchRepository } from './modules/search/search_repository.js';
import { createSearchService } from './modules/search/search_service.js';
import { createShareModules } from './modules/sharing/share_module.js';
import { createShareRepository } from './modules/sharing/share_repository.js';
import { createShareService } from './modules/sharing/share_service.js';
import { buildShareUrl } from './modules/sharing/share_url.js';
import { createUserRepository } from './modules/users/user_repository.js';
import { createAuthMiddleware } from './shared/auth/auth_middleware.js';
import { createTokenService } from './shared/auth/token_service.js';
import { createLocalFileStorage } from './shared/storage/file_storage.js';
import type { FileStorage } from './shared/storage/file_storage.js';
import { createImageUploadMiddleware } from './shared/storage/image_upload.js';

export interface ExternalDependencies {
  storage: FileStorage;
  aiProvider: AiProvider | null;
  httpClient: SafeHttpClient;
  frames: FrameExtractor;
  sound: AudioTranscriber;
  verifiers: {
    google: IdentityVerifier;
    apple: IdentityVerifier;
  };
}

export const buildExternalDependencies = (config: AppConfig): ExternalDependencies => ({
  storage: createLocalFileStorage(config.uploadsDir, config.publicApiUrl),
  aiProvider: createAiProvider(config.ai),
  httpClient: createSafeHttpClient(),
  frames: createFrameExtractor({ ffmpegPath: config.ffmpegPath }),
  sound: createAudioTranscriber({ ...config.transcription, ffmpegPath: config.ffmpegPath }),
  verifiers: {
    google: createGoogleVerifier(config.googleClientId),
    apple: createAppleVerifier(config.appleClientId),
  },
});

export const buildModules = (
  config: AppConfig,
  db: Database,
  overrides: Partial<ExternalDependencies> = {},
): ApiModule[] => {
  const external = { ...buildExternalDependencies(config), ...overrides };
  const tokens = createTokenService(config.jwt);
  const users = createUserRepository(db);
  const auth = createAuthMiddleware({ tokens, userExists: users.exists });
  const imageUpload = createImageUploadMiddleware(config.maxImageBytes);

  const authService = createAuthService({ users, tokens, storage: external.storage, verifiers: external.verifiers });
  const categories = createCategoryRepository(db);
  const recipeRepository = createRecipeRepository(db);
  const follows = createFollowRepository(db);
  const shares = createShareRepository(db);
  const recipeService = createRecipeService({
    recipes: recipeRepository,
    categories,
    storage: external.storage,
    followLookup: follows.findFollowedAmong,
    canReadThroughShare: shares.isSharedWith,
    resolveShareUrl: (record) => (record.shareToken ? buildShareUrl(config.appUrl, record.shareToken) : null),
  });
  const shareService = createShareService({
    recipes: recipeRepository,
    shares,
    users,
    recipeService,
    followLookup: follows.findFollowedAmong,
    storage: external.storage,
    appUrl: config.appUrl,
  });
  const searchService = createSearchService({
    search: createSearchRepository(db),
    recipes: recipeRepository,
    recipeService,
    followLookup: follows.findFollowedAmong,
    storage: external.storage,
  });
  const profileService = createProfileService({
    users,
    follows,
    recipes: recipeRepository,
    recipeService,
    storage: external.storage,
  });
  const aiService = createAiService({
    provider: external.aiProvider,
    categories,
    httpClient: external.httpClient,
    frames: external.frames,
    sound: external.sound,
  });
  const accountService = createAccountService({
    users,
    storage: external.storage,
    listOwnedImagePaths: recipeService.listOwnedImagePaths,
  });

  return [
    createAuthModule(authService),
    createAccountModule({ service: accountService, auth, imageUpload }),
    createCategoryModule(categories),
    ...createShareModules(shareService, auth),
    createRecipeModule({ service: recipeService, auth, imageUpload }),
    createProfileModule(profileService, auth),
    createSearchModule(searchService, auth),
    createAiModule({ service: aiService, auth, maxFileBytes: config.maxAiFileBytes }),
  ];
};
