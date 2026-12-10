import { SignJWT, generateKeyPair } from 'jose';
import { describe, expect, it } from 'vitest';
import { createAppleVerifier, createGoogleVerifier } from '../../src/modules/auth/identity_verifier.js';
import type { GoogleTokenClient } from '../../src/modules/auth/identity_verifier.js';

const CLIENT_ID = 'client-id';

const buildGoogleClient = (payload: { sub: string; given_name?: string; family_name?: string } | undefined): GoogleTokenClient => ({
  verifyIdToken: async ({ audience }) => {
    if (audience !== CLIENT_ID) {
      throw new Error('Wrong audience');
    }
    return { getPayload: () => payload };
  },
});

describe('google verifier', () => {
  it('returns the identity found in the token', async () => {
    const verifier = createGoogleVerifier(CLIENT_ID, buildGoogleClient({ sub: 'g-1', given_name: 'Marie', family_name: 'Curie' }));

    expect(await verifier.verify('token')).toEqual({ provider: 'google', subject: 'g-1', firstName: 'Marie', lastName: 'Curie' });
  });

  it('defaults missing names to empty strings', async () => {
    const verifier = createGoogleVerifier(CLIENT_ID, buildGoogleClient({ sub: 'g-1' }));

    expect(await verifier.verify('token')).toMatchObject({ firstName: '', lastName: '' });
  });

  it('answers 401 when the token is refused or has no subject', async () => {
    const refused = createGoogleVerifier('other-client', buildGoogleClient({ sub: 'g-1' }));
    const empty = createGoogleVerifier(CLIENT_ID, buildGoogleClient(undefined));

    await expect(refused.verify('token')).rejects.toMatchObject({ status: 401 });
    await expect(empty.verify('token')).rejects.toMatchObject({ status: 401 });
  });

  it('answers 503 when the client id is not configured', async () => {
    const verifier = createGoogleVerifier('', buildGoogleClient({ sub: 'g-1' }));

    await expect(verifier.verify('token')).rejects.toMatchObject({ status: 503 });
  });
});

describe('apple verifier', () => {
  const signToken = async (claims: { issuer: string; audience: string; subject?: string }) => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const builder = new SignJWT({})
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(claims.issuer)
      .setAudience(claims.audience)
      .setExpirationTime('5m');
    const token = await (claims.subject ? builder.setSubject(claims.subject) : builder).sign(privateKey);
    return { token, resolver: async () => publicKey };
  };

  it('returns the identity found in the token', async () => {
    const { token, resolver } = await signToken({ issuer: 'https://appleid.apple.com', audience: CLIENT_ID, subject: 'a-1' });

    expect(await createAppleVerifier(CLIENT_ID, resolver).verify(token)).toEqual({
      provider: 'apple',
      subject: 'a-1',
      firstName: '',
      lastName: '',
    });
  });

  it('refuses a wrong issuer, a wrong audience or a missing subject', async () => {
    const wrongIssuer = await signToken({ issuer: 'https://evil.example', audience: CLIENT_ID, subject: 'a-1' });
    const wrongAudience = await signToken({ issuer: 'https://appleid.apple.com', audience: 'other', subject: 'a-1' });
    const noSubject = await signToken({ issuer: 'https://appleid.apple.com', audience: CLIENT_ID });

    await expect(createAppleVerifier(CLIENT_ID, wrongIssuer.resolver).verify(wrongIssuer.token)).rejects.toMatchObject({ status: 401 });
    await expect(createAppleVerifier(CLIENT_ID, wrongAudience.resolver).verify(wrongAudience.token)).rejects.toMatchObject({ status: 401 });
    await expect(createAppleVerifier(CLIENT_ID, noSubject.resolver).verify(noSubject.token)).rejects.toMatchObject({ status: 401 });
  });

  it('answers 503 when the client id is not configured', async () => {
    const { token, resolver } = await signToken({ issuer: 'https://appleid.apple.com', audience: CLIENT_ID, subject: 'a-1' });

    await expect(createAppleVerifier('', resolver).verify(token)).rejects.toMatchObject({ status: 503 });
  });
});
