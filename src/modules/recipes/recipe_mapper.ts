import type { FileStorage } from '../../shared/storage/file_storage.js';
import { toUserSummary } from '../users/user_summary.js';
import type { RecipeRecord, RecipeResponse, RecipeSummaryResponse } from './recipe_types.js';

export interface RecipeViewContext {
  viewerId: string | null;
  followedOwnerIds: Set<string>;
  shareUrl?: string | null;
}

export const toRecipeSummary = (
  record: RecipeRecord,
  storage: FileStorage,
  { viewerId, followedOwnerIds }: RecipeViewContext,
): RecipeSummaryResponse => ({
  id: record.id,
  title: record.title,
  imageUrl: storage.urlFor(record.imagePath),
  category: record.category,
  servings: record.servings,
  prepTimeMinutes: record.prepTimeMinutes,
  visibility: record.visibility,
  owner: toUserSummary(
    {
      id: record.ownerId,
      username: record.ownerUsername,
      profileName: record.ownerProfileName,
      avatarPath: record.ownerAvatarPath,
    },
    storage,
    viewerId !== record.ownerId && followedOwnerIds.has(record.ownerId),
  ),
  createdAt: record.createdAt.toISOString(),
  updatedAt: record.updatedAt.toISOString(),
});

export const toRecipeResponse = (record: RecipeRecord, storage: FileStorage, context: RecipeViewContext): RecipeResponse => {
  const isOwner = context.viewerId === record.ownerId;

  return {
    ...toRecipeSummary(record, storage, context),
    ingredients: record.ingredients,
    steps: record.steps,
    sourceUrl: record.sourceUrl,
    notes: record.notes,
    isOwner,
    shareUrl: isOwner ? (context.shareUrl ?? null) : null,
  };
};
