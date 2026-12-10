import { SignJWT, jwtVerify } from 'jose';
import { unauthorized } from '../errors/app_error.js';
import type { IdentityProvider } from './auth_types.js';

const ALGORITHM = 'HS256';
const ACCESS_TOKEN_TYPE = 'access';
const REGISTRATION_TOKEN_TYPE = 'registration';
const REGISTRATION_TOKEN_LIFETIME = '15m';

export interface RegistrationClaims {
  provider: IdentityProvider;
  subject: string;
  firstName: string;
  lastName: string;
}

export interface TokenService {
  signAccessToken: (userId: string) => Promise<string>;
  verifyAccessToken: (token: string) => Promise<string>;
  signRegistrationToken: (claims: RegistrationClaims) => Promise<string>;
  verifyRegistrationToken: (token: string) => Promise<RegistrationClaims>;
}

export interface TokenSettings {
  secret: string;
  expiresIn: string;
}

export const createTokenService = ({ secret, expiresIn }: TokenSettings): TokenService => {
  const key = new TextEncoder().encode(secret);

  const verify = async (token: string, expectedType: string) => {
    try {
      const { payload } = await jwtVerify(token, key, { algorithms: [ALGORITHM] });
      if (payload.typ !== expectedType) {
        throw new Error('Unexpected token type');
      }
      return payload;
    } catch {
      throw unauthorized('Invalid or expired token');
    }
  };

  const signAccessToken = (userId: string) =>
    new SignJWT({ typ: ACCESS_TOKEN_TYPE })
      .setProtectedHeader({ alg: ALGORITHM })
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime(expiresIn)
      .sign(key);

  const verifyAccessToken = async (token: string) => {
    const payload = await verify(token, ACCESS_TOKEN_TYPE);
    if (!payload.sub) {
      throw unauthorized('Invalid or expired token');
    }
    return payload.sub;
  };

  const signRegistrationToken = ({ provider, subject, firstName, lastName }: RegistrationClaims) =>
    new SignJWT({ typ: REGISTRATION_TOKEN_TYPE, provider, firstName, lastName })
      .setProtectedHeader({ alg: ALGORITHM })
      .setSubject(subject)
      .setIssuedAt()
      .setExpirationTime(REGISTRATION_TOKEN_LIFETIME)
      .sign(key);

  const verifyRegistrationToken = async (token: string): Promise<RegistrationClaims> => {
    const payload = await verify(token, REGISTRATION_TOKEN_TYPE);
    const { provider, firstName, lastName } = payload;
    if (!payload.sub || (provider !== 'google' && provider !== 'apple')) {
      throw unauthorized('Invalid or expired token');
    }
    return {
      provider,
      subject: payload.sub,
      firstName: typeof firstName === 'string' ? firstName : '',
      lastName: typeof lastName === 'string' ? lastName : '',
    };
  };

  return { signAccessToken, verifyAccessToken, signRegistrationToken, verifyRegistrationToken };
};
