import type { Express } from 'express';
import { createApp } from '../../src/app.js';
import { buildModules } from '../../src/container.js';
import type { ExternalDependencies } from '../../src/container.js';
import { createUserRepository } from '../../src/modules/users/user_repository.js';
import type { NewUser, UserRecord } from '../../src/modules/users/user_types.js';
import { createTokenService } from '../../src/shared/auth/token_service.js';
import type { TokenService } from '../../src/shared/auth/token_service.js';
import { createFakeVerifier } from './fake_identity_verifier.js';
import { createFakeStorage } from './fake_storage.js';
import type { FakeStorage } from './fake_storage.js';
import { createTestDatabase } from './pglite_database.js';
import type { TestDatabase } from './pglite_database.js';
import { buildTestConfig } from './test_config.js';

export interface TestUser {
  user: UserRecord;
  token: string;
  authorization: string;
}

export interface TestContext {
  app: Express;
  db: TestDatabase;
  tokens: TokenService;
  storage: FakeStorage;
  createUser: (overrides?: Partial<NewUser>) => Promise<TestUser>;
  reset: () => Promise<void>;
  close: () => Promise<void>;
}

export interface TestContextOptions {
  env?: Record<string, string>;
  overrides?: Partial<ExternalDependencies>;
}

export const createTestContext = async ({ env = {}, overrides = {} }: TestContextOptions = {}): Promise<TestContext> => {
  const db = await createTestDatabase();
  const config = buildTestConfig(env);
  const storage = createFakeStorage();
  const buildApp = () =>
    createApp({
      config,
      modules: buildModules(config, db, {
        storage,
        verifiers: { google: createFakeVerifier('google'), apple: createFakeVerifier('apple') },
        ...overrides,
      }),
    });
  let app = buildApp();
  const tokens = createTokenService(config.jwt);
  const users = createUserRepository(db);
  let counter = 0;

  const createUser = async (userOverrides: Partial<NewUser> = {}): Promise<TestUser> => {
    counter += 1;
    const user = await users.create({
      provider: 'google',
      providerSubject: `subject_${counter}`,
      username: `cook_${counter}`,
      profileName: `Cook ${counter}`,
      firstName: 'Marie',
      lastName: 'Curie',
      birthDate: null,
      ...userOverrides,
    });
    const token = await tokens.signAccessToken(user.id);
    return { user, token, authorization: `Bearer ${token}` };
  };

  const reset = async () => {
    await db.query('TRUNCATE users CASCADE');
    storage.files.clear();
    app = buildApp();
  };

  return {
    get app() {
      return app;
    },
    db,
    tokens,
    storage,
    createUser,
    reset,
    close: () => db.close(),
  };
};
