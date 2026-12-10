import type { IdentityProvider } from '../../shared/auth/auth_types.js';

export interface UserRecord {
  id: string;
  provider: IdentityProvider;
  providerSubject: string;
  username: string;
  profileName: string;
  firstName: string;
  lastName: string;
  birthDate: string | null;
  avatarPath: string | null;
  createdAt: Date;
}

export interface NewUser {
  provider: IdentityProvider;
  providerSubject: string;
  username: string;
  profileName: string;
  firstName: string;
  lastName: string;
  birthDate: string | null;
}

export interface UserChanges {
  username?: string;
  profileName?: string;
  firstName?: string;
  lastName?: string;
  birthDate?: string | null;
  avatarPath?: string | null;
}

export interface MeResponse {
  id: string;
  username: string;
  profileName: string;
  avatarUrl: string | null;
  firstName: string;
  lastName: string;
  birthDate: string | null;
  createdAt: string;
}
