import type { FileStorage } from '../../shared/storage/file_storage.js';
import type { MeResponse, UserRecord } from './user_types.js';

export const toMeResponse = (user: UserRecord, storage: FileStorage): MeResponse => ({
  id: user.id,
  username: user.username,
  profileName: user.profileName,
  avatarUrl: storage.urlFor(user.avatarPath),
  firstName: user.firstName,
  lastName: user.lastName,
  birthDate: user.birthDate,
  createdAt: user.createdAt.toISOString(),
});
