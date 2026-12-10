import type { ApiModule } from './app.js';
import type { AppConfig } from './config/env.js';
import type { Database } from './db/pool.js';
import { createAccountModule } from './modules/account/account_module.js';
import { createAccountService } from './modules/account/account_service.js';
import { createAuthModule } from './modules/auth/auth_module.js';
import { createAuthService } from './modules/auth/auth_service.js';
import { createAppleVerifier, createGoogleVerifier } from './modules/auth/identity_verifier.js';
import type { IdentityVerifier } from './modules/auth/identity_verifier.js';
import { createUserRepository } from './modules/users/user_repository.js';
import { createAuthMiddleware } from './shared/auth/auth_middleware.js';
import { createTokenService } from './shared/auth/token_service.js';
import { createLocalFileStorage } from './shared/storage/file_storage.js';
import type { FileStorage } from './shared/storage/file_storage.js';
import { createImageUploadMiddleware } from './shared/storage/image_upload.js';

export interface ExternalDependencies {
  storage: FileStorage;
  verifiers: {
    google: IdentityVerifier;
    apple: IdentityVerifier;
  };
}

export const buildExternalDependencies = (config: AppConfig): ExternalDependencies => ({
  storage: createLocalFileStorage(config.uploadsDir, config.publicApiUrl),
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
  const accountService = createAccountService({ users, storage: external.storage });

  return [
    createAuthModule(authService),
    createAccountModule({ service: accountService, auth, imageUpload }),
  ];
};
