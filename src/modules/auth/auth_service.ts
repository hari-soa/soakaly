import { isUniqueViolation } from '../../db/errors.js';
import type { IdentityProvider } from '../../shared/auth/auth_types.js';
import type { TokenService } from '../../shared/auth/token_service.js';
import { conflict } from '../../shared/errors/app_error.js';
import type { FileStorage } from '../../shared/storage/file_storage.js';
import { toMeResponse } from '../users/user_mapper.js';
import { isReservedUsername } from '../users/user_schemas.js';
import type { UserRepository } from '../users/user_repository.js';
import type { MeResponse } from '../users/user_types.js';
import type { IdentityVerifier } from './identity_verifier.js';
import type { RegisterInput } from './auth_schemas.js';

export interface AuthenticatedSession {
  status: 'authenticated';
  token: string;
  user: MeResponse;
}

export interface RegistrationRequired {
  status: 'registration_required';
  registrationToken: string;
  prefill: { firstName: string; lastName: string };
}

export interface RegistrationResult {
  session: AuthenticatedSession;
  created: boolean;
}

export interface NameHints {
  firstName?: string | undefined;
  lastName?: string | undefined;
}

export interface AuthService {
  signIn: (provider: IdentityProvider, idToken: string, hints?: NameHints) => Promise<AuthenticatedSession | RegistrationRequired>;
  register: (input: RegisterInput) => Promise<RegistrationResult>;
  isUsernameAvailable: (username: string) => Promise<boolean>;
}

export interface AuthServiceDependencies {
  users: UserRepository;
  tokens: TokenService;
  storage: FileStorage;
  verifiers: Record<IdentityProvider, IdentityVerifier>;
}

export const createAuthService = ({ users, tokens, storage, verifiers }: AuthServiceDependencies): AuthService => {
  const openSession = async (userId: string, user: Parameters<typeof toMeResponse>[0]): Promise<AuthenticatedSession> => ({
    status: 'authenticated',
    token: await tokens.signAccessToken(userId),
    user: toMeResponse(user, storage),
  });

  const isUsernameAvailable = async (username: string) =>
    !isReservedUsername(username) && !(await users.isUsernameTaken(username));

  const signIn: AuthService['signIn'] = async (provider, idToken, hints = {}) => {
    const identity = await verifiers[provider].verify(idToken);
    const existing = await users.findByProvider(provider, identity.subject);
    if (existing) {
      return openSession(existing.id, existing);
    }

    const firstName = identity.firstName || hints.firstName || '';
    const lastName = identity.lastName || hints.lastName || '';
    const registrationToken = await tokens.signRegistrationToken({
      provider,
      subject: identity.subject,
      firstName,
      lastName,
    });
    return { status: 'registration_required', registrationToken, prefill: { firstName, lastName } };
  };

  const register: AuthService['register'] = async (input) => {
    const claims = await tokens.verifyRegistrationToken(input.registrationToken);

    const existing = await users.findByProvider(claims.provider, claims.subject);
    if (existing) {
      return { session: await openSession(existing.id, existing), created: false };
    }
    if (!(await isUsernameAvailable(input.username))) {
      throw conflict('Username is already taken');
    }

    try {
      const user = await users.create({
        provider: claims.provider,
        providerSubject: claims.subject,
        username: input.username,
        profileName: input.profileName ?? input.firstName,
        firstName: input.firstName,
        lastName: input.lastName,
        birthDate: input.birthDate ?? null,
      });
      return { session: await openSession(user.id, user), created: true };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflict('Username is already taken');
      }
      throw error;
    }
  };

  return { signIn, register, isUsernameAvailable };
};
