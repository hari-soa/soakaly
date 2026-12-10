import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { createTokenService } from '../../src/shared/auth/token_service.js';

const SECRET = 'test_secret_with_more_than_thirty_two_characters';

const buildService = (expiresIn = '30d') => createTokenService({ secret: SECRET, expiresIn });

describe('token service', () => {
  it('signs and verifies an access token', async () => {
    const service = buildService();

    const token = await service.signAccessToken('user-1');

    expect(await service.verifyAccessToken(token)).toBe('user-1');
  });

  it('rejects an expired access token', async () => {
    const service = buildService('1s');
    const key = new TextEncoder().encode(SECRET);
    const expired = await new SignJWT({ typ: 'access' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-1')
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(key);

    await expect(service.verifyAccessToken(expired)).rejects.toMatchObject({ status: 401 });
  });

  it('rejects a token signed with another secret', async () => {
    const other = createTokenService({ secret: 'another_secret_with_more_than_thirty_two_chars', expiresIn: '1d' });

    const token = await other.signAccessToken('user-1');

    await expect(buildService().verifyAccessToken(token)).rejects.toMatchObject({ status: 401 });
  });

  it('rejects garbage', async () => {
    await expect(buildService().verifyAccessToken('not-a-token')).rejects.toMatchObject({ status: 401 });
  });

  it('signs and verifies a registration token', async () => {
    const service = buildService();

    const token = await service.signRegistrationToken({
      provider: 'apple',
      subject: 'apple-subject',
      firstName: 'Ada',
      lastName: 'Lovelace',
    });

    expect(await service.verifyRegistrationToken(token)).toEqual({
      provider: 'apple',
      subject: 'apple-subject',
      firstName: 'Ada',
      lastName: 'Lovelace',
    });
  });

  it('does not accept an access token as a registration token and the other way round', async () => {
    const service = buildService();
    const access = await service.signAccessToken('user-1');
    const registration = await service.signRegistrationToken({ provider: 'google', subject: 's', firstName: '', lastName: '' });

    await expect(service.verifyRegistrationToken(access)).rejects.toMatchObject({ status: 401 });
    await expect(service.verifyAccessToken(registration)).rejects.toMatchObject({ status: 401 });
  });
});
