import { isUniqueViolation } from '../../db/errors.js';
import { conflict, notFound } from '../../shared/errors/app_error.js';
import type { FileStorage, StoredImage } from '../../shared/storage/file_storage.js';
import { toMeResponse } from '../users/user_mapper.js';
import { isReservedUsername } from '../users/user_schemas.js';
import type { UserRepository } from '../users/user_repository.js';
import type { MeResponse, UserChanges } from '../users/user_types.js';
import type { UpdateMeInput } from './account_schemas.js';

export interface AccountService {
  getMe: (userId: string) => Promise<MeResponse>;
  updateMe: (userId: string, input: UpdateMeInput) => Promise<MeResponse>;
  setAvatar: (userId: string, image: StoredImage) => Promise<MeResponse>;
  removeAvatar: (userId: string) => Promise<MeResponse>;
  deleteAccount: (userId: string) => Promise<void>;
}

export interface AccountServiceDependencies {
  users: UserRepository;
  storage: FileStorage;
  listOwnedImagePaths?: (userId: string) => Promise<string[]>;
}

export const createAccountService = ({
  users,
  storage,
  listOwnedImagePaths = async () => [],
}: AccountServiceDependencies): AccountService => {
  const requireUser = async (userId: string) => {
    const user = await users.findById(userId);
    if (!user) {
      throw notFound('Account not found');
    }
    return user;
  };

  const getMe: AccountService['getMe'] = async (userId) => toMeResponse(await requireUser(userId), storage);

  const updateMe: AccountService['updateMe'] = async (userId, input) => {
    const current = await requireUser(userId);

    if (input.username !== undefined && input.username !== current.username) {
      if (isReservedUsername(input.username) || (await users.isUsernameTaken(input.username))) {
        throw conflict('Username is already taken');
      }
    }

    try {
      const updated = await users.update(userId, input as UserChanges);
      return toMeResponse(updated ?? current, storage);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflict('Username is already taken');
      }
      throw error;
    }
  };

  const setAvatar: AccountService['setAvatar'] = async (userId, image) => {
    const current = await requireUser(userId);
    const newPath = await storage.save('avatars', image);

    try {
      const updated = await users.update(userId, { avatarPath: newPath });
      await storage.remove(current.avatarPath);
      return toMeResponse(updated ?? current, storage);
    } catch (error) {
      await storage.remove(newPath);
      throw error;
    }
  };

  const removeAvatar: AccountService['removeAvatar'] = async (userId) => {
    const current = await requireUser(userId);
    const updated = await users.update(userId, { avatarPath: null });
    await storage.remove(current.avatarPath);
    return toMeResponse(updated ?? current, storage);
  };

  const deleteAccount: AccountService['deleteAccount'] = async (userId) => {
    const current = await requireUser(userId);
    const ownedImagePaths = await listOwnedImagePaths(userId);
    await users.remove(userId);
    await Promise.all([current.avatarPath, ...ownedImagePaths].map((path) => storage.remove(path)));
  };

  return { getMe, updateMe, setAvatar, removeAvatar, deleteAccount };
};
