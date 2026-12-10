import { badRequest, notFound } from '../../shared/errors/app_error.js';
import { buildPage } from '../../shared/http/pagination.js';
import type { Page, PageRequest } from '../../shared/http/pagination.js';
import type { FileStorage } from '../../shared/storage/file_storage.js';
import type { RecipeRepository } from '../recipes/recipe_repository.js';
import type { RecipeService } from '../recipes/recipe_service.js';
import type { RecipeRecord, RecipeResponse, RecipeSummaryResponse } from '../recipes/recipe_types.js';
import type { UserRepository } from '../users/user_repository.js';
import { toUserSummary } from '../users/user_summary.js';
import type { FollowLookup, UserSummaryResponse } from '../users/user_summary.js';
import type { ShareRepository } from './share_repository.js';
import { buildShareUrl, generateShareToken, isShareToken } from './share_url.js';

export interface ShareLinkResponse {
  url: string;
}

export interface ShareService {
  createShareLink: (ownerId: string, recipeId: string) => Promise<ShareLinkResponse>;
  revokeShareLink: (ownerId: string, recipeId: string) => Promise<void>;
  getSharedRecipe: (token: string, viewerId: string | null) => Promise<RecipeResponse>;
  listRecipients: (ownerId: string, recipeId: string) => Promise<UserSummaryResponse[]>;
  shareWithUsers: (ownerId: string, recipeId: string, usernames: string[]) => Promise<UserSummaryResponse[]>;
  unshare: (ownerId: string, recipeId: string, username: string) => Promise<void>;
  listSharedWithMe: (userId: string, page: PageRequest) => Promise<Page<RecipeSummaryResponse>>;
}

export interface ShareServiceDependencies {
  recipes: RecipeRepository;
  shares: ShareRepository;
  users: UserRepository;
  recipeService: RecipeService;
  followLookup: FollowLookup;
  storage: FileStorage;
  appUrl: string;
}

export const createShareService = ({
  recipes,
  shares,
  users,
  recipeService,
  followLookup,
  storage,
  appUrl,
}: ShareServiceDependencies): ShareService => {
  const findOwned = async (ownerId: string, recipeId: string): Promise<RecipeRecord> => {
    const record = await recipes.findById(recipeId);
    if (!record || record.ownerId !== ownerId) {
      throw notFound('Recipe not found');
    }
    return record;
  };

  const presentRecipients = async (ownerId: string, recipeId: string) => {
    const recipients = await shares.listRecipients(recipeId);
    const followed = await followLookup(ownerId, recipients.map((recipient) => recipient.id));
    return recipients.map((recipient) => toUserSummary(recipient, storage, followed.has(recipient.id)));
  };

  const createShareLink: ShareService['createShareLink'] = async (ownerId, recipeId) => {
    await findOwned(ownerId, recipeId);
    const token = await recipes.ensureShareToken(recipeId, generateShareToken());
    return { url: buildShareUrl(appUrl, token) };
  };

  const revokeShareLink: ShareService['revokeShareLink'] = async (ownerId, recipeId) => {
    await findOwned(ownerId, recipeId);
    await recipes.clearShareToken(recipeId);
  };

  const getSharedRecipe: ShareService['getSharedRecipe'] = async (token, viewerId) => {
    const record = isShareToken(token) ? await recipes.findByShareToken(token) : null;
    if (!record) {
      throw notFound('Recipe not found');
    }
    return recipeService.present(record, viewerId);
  };

  const listRecipients: ShareService['listRecipients'] = async (ownerId, recipeId) => {
    await findOwned(ownerId, recipeId);
    return presentRecipients(ownerId, recipeId);
  };

  const shareWithUsers: ShareService['shareWithUsers'] = async (ownerId, recipeId, usernames) => {
    await findOwned(ownerId, recipeId);

    const found = await users.findManyByUsernames(usernames);
    const foundUsernames = new Set(found.map((user) => user.username));
    const unknown = usernames.filter((username) => !foundUsernames.has(username));
    if (unknown.length > 0) {
      throw notFound('Some usernames do not exist', { usernames: unknown });
    }
    if (found.some((user) => user.id === ownerId)) {
      throw badRequest('You cannot share a recipe with yourself');
    }

    await shares.addRecipients(recipeId, found.map((user) => user.id));
    return presentRecipients(ownerId, recipeId);
  };

  const unshare: ShareService['unshare'] = async (ownerId, recipeId, username) => {
    await findOwned(ownerId, recipeId);
    const user = await users.findByUsername(username);
    if (!user) {
      throw notFound('User not found');
    }
    await shares.removeRecipient(recipeId, user.id);
  };

  const listSharedWithMe: ShareService['listSharedWithMe'] = async (userId, page) => {
    const { records, total } = await recipes.findSharedWithUser(userId, page);
    return buildPage(await recipeService.summarize(records, userId), total, page);
  };

  return { createShareLink, revokeShareLink, getSharedRecipe, listRecipients, shareWithUsers, unshare, listSharedWithMe };
};
