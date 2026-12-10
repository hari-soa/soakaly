import { OAuth2Client } from 'google-auth-library';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { JWTVerifyGetKey } from 'jose';
import type { IdentityProvider } from '../../shared/auth/auth_types.js';
import { serviceUnavailable, unauthorized } from '../../shared/errors/app_error.js';

const APPLE_ISSUER = 'https://appleid.apple.com';
const APPLE_KEYS_URL = 'https://appleid.apple.com/auth/keys';

export interface VerifiedIdentity {
  provider: IdentityProvider;
  subject: string;
  firstName: string;
  lastName: string;
}

export interface IdentityVerifier {
  verify: (idToken: string) => Promise<VerifiedIdentity>;
}

export interface GoogleTokenClient {
  verifyIdToken: (options: { idToken: string; audience: string }) => Promise<{
    getPayload: () => { sub: string; given_name?: string; family_name?: string } | undefined;
  }>;
}

export const createGoogleVerifier = (
  clientId: string,
  client: GoogleTokenClient = new OAuth2Client(),
): IdentityVerifier => ({
  verify: async (idToken) => {
    if (!clientId) {
      throw serviceUnavailable('Google sign in is not configured');
    }

    try {
      const ticket = await client.verifyIdToken({ idToken, audience: clientId });
      const payload = ticket.getPayload();
      if (!payload?.sub) {
        throw new Error('Missing subject');
      }
      return {
        provider: 'google',
        subject: payload.sub,
        firstName: payload.given_name ?? '',
        lastName: payload.family_name ?? '',
      };
    } catch {
      throw unauthorized('Invalid Google identity token');
    }
  },
});

export const createAppleVerifier = (
  clientId: string,
  keyResolver: JWTVerifyGetKey = createRemoteJWKSet(new URL(APPLE_KEYS_URL)),
): IdentityVerifier => ({
  verify: async (idToken) => {
    if (!clientId) {
      throw serviceUnavailable('Apple sign in is not configured');
    }

    try {
      const { payload } = await jwtVerify(idToken, keyResolver, { issuer: APPLE_ISSUER, audience: clientId });
      if (!payload.sub) {
        throw new Error('Missing subject');
      }
      return { provider: 'apple', subject: payload.sub, firstName: '', lastName: '' };
    } catch {
      throw unauthorized('Invalid Apple identity token');
    }
  },
});
