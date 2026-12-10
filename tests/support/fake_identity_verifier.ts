import type { IdentityProvider } from '../../src/shared/auth/auth_types.js';
import { unauthorized } from '../../src/shared/errors/app_error.js';
import type { IdentityVerifier } from '../../src/modules/auth/identity_verifier.js';

export const buildFakeIdToken = (subject: string, firstName = '', lastName = ''): string =>
  `valid:${subject}:${firstName}:${lastName}`;

export const createFakeVerifier = (provider: IdentityProvider): IdentityVerifier => ({
  verify: async (idToken) => {
    const [marker, subject, firstName = '', lastName = ''] = idToken.split(':');
    if (marker !== 'valid' || !subject) {
      throw unauthorized('Invalid identity token');
    }
    return { provider, subject, firstName, lastName };
  },
});
