import type { FileStorage } from '../../shared/storage/file_storage.js';

export interface UserSummaryResponse {
  id: string;
  username: string;
  profileName: string;
  avatarUrl: string | null;
  isFollowing: boolean;
}

export interface UserSummarySource {
  id: string;
  username: string;
  profileName: string;
  avatarPath: string | null;
}

export const toUserSummary = (user: UserSummarySource, storage: FileStorage, isFollowing = false): UserSummaryResponse => ({
  id: user.id,
  username: user.username,
  profileName: user.profileName,
  avatarUrl: storage.urlFor(user.avatarPath),
  isFollowing,
});

export type FollowLookup = (viewerId: string | null, userIds: string[]) => Promise<Set<string>>;

export const NO_FOLLOWS: FollowLookup = async () => new Set();
