import { badRequest, notFound } from '../../shared/errors/app_error.js';
import { buildPage } from '../../shared/http/pagination.js';
import type { Page, PageRequest } from '../../shared/http/pagination.js';
import type { FileStorage, StoredImage } from '../../shared/storage/file_storage.js';
import type { CategoryRepository } from '../categories/category_repository.js';
import { NO_FOLLOWS } from '../users/user_summary.js';
import type { FollowLookup } from '../users/user_summary.js';
import type { RecipeCriteria } from './recipe_query.js';
import { toRecipeResponse, toRecipeSummary } from './recipe_mapper.js';
import type { RecipeRepository } from './recipe_repository.js';
import type { RecipeInput, RecipeRecord, RecipeResponse, RecipeSummaryResponse } from './recipe_types.js';

export interface RecipeService {
  create: (ownerId: string, input: RecipeInput) => Promise<RecipeResponse>;
  listOwn: (ownerId: string, criteria: Omit<RecipeCriteria, 'ownerId'>, page: PageRequest) => Promise<Page<RecipeSummaryResponse>>;
  get: (id: string, viewerId: string | null) => Promise<RecipeResponse>;
  update: (ownerId: string, id: string, input: RecipeInput) => Promise<RecipeResponse>;
  remove: (ownerId: string, id: string) => Promise<void>;
  setImage: (ownerId: string, id: string, image: StoredImage) => Promise<RecipeResponse>;
  removeImage: (ownerId: string, id: string) => Promise<RecipeResponse>;
  copy: (userId: string, id: string) => Promise<RecipeResponse>;
  listOwnedImagePaths: (ownerId: string) => Promise<string[]>;
  summarize: (records: RecipeRecord[], viewerId: string | null) => Promise<RecipeSummaryResponse[]>;
  present: (record: RecipeRecord, viewerId: string | null) => Promise<RecipeResponse>;
}

export interface RecipeServiceDependencies {
  recipes: RecipeRepository;
  categories: CategoryRepository;
  storage: FileStorage;
  followLookup?: FollowLookup;
  canReadThroughShare?: (recipeId: string, viewerId: string) => Promise<boolean>;
  resolveShareUrl?: (record: RecipeRecord) => string | null;
}

export const createRecipeService = ({
  recipes,
  categories,
  storage,
  followLookup = NO_FOLLOWS,
  canReadThroughShare = async () => false,
  resolveShareUrl = () => null,
}: RecipeServiceDependencies): RecipeService => {
  const loadFollowedOwners = async (records: RecipeRecord[], viewerId: string | null) =>
    viewerId ? followLookup(viewerId, [...new Set(records.map((record) => record.ownerId))]) : new Set<string>();

  const summarize: RecipeService['summarize'] = async (records, viewerId) => {
    const followedOwnerIds = await loadFollowedOwners(records, viewerId);
    return records.map((record) => toRecipeSummary(record, storage, { viewerId, followedOwnerIds }));
  };

  const present: RecipeService['present'] = async (record, viewerId) => {
    const followedOwnerIds = await loadFollowedOwners([record], viewerId);
    return toRecipeResponse(record, storage, { viewerId, followedOwnerIds, shareUrl: resolveShareUrl(record) });
  };

  const assertCategoryExists = async (slug: string) => {
    if (!(await categories.exists(slug))) {
      throw badRequest('Unknown category', { category: slug });
    }
  };

  const canRead = async (record: RecipeRecord, viewerId: string | null) => {
    if (record.visibility === 'public' || record.ownerId === viewerId) {
      return true;
    }
    return viewerId ? canReadThroughShare(record.id, viewerId) : false;
  };

  const findReadable = async (id: string, viewerId: string | null) => {
    const record = await recipes.findById(id);
    if (!record || !(await canRead(record, viewerId))) {
      throw notFound('Recipe not found');
    }
    return record;
  };

  const findOwned = async (ownerId: string, id: string) => {
    const record = await recipes.findById(id);
    if (!record || record.ownerId !== ownerId) {
      throw notFound('Recipe not found');
    }
    return record;
  };

  const create: RecipeService['create'] = async (ownerId, input) => {
    await assertCategoryExists(input.category);
    return present(await recipes.create(ownerId, input), ownerId);
  };

  const listOwn: RecipeService['listOwn'] = async (ownerId, criteria, page) => {
    const { records, total } = await recipes.findPage({ ...criteria, ownerId }, page);
    return buildPage(await summarize(records, ownerId), total, page);
  };

  const get: RecipeService['get'] = async (id, viewerId) => present(await findReadable(id, viewerId), viewerId);

  const update: RecipeService['update'] = async (ownerId, id, input) => {
    await findOwned(ownerId, id);
    await assertCategoryExists(input.category);
    const updated = await recipes.replace(id, input);
    if (!updated) {
      throw notFound('Recipe not found');
    }
    return present(updated, ownerId);
  };

  const remove: RecipeService['remove'] = async (ownerId, id) => {
    const record = await findOwned(ownerId, id);
    await recipes.remove(id);
    await storage.remove(record.imagePath);
  };

  const setImage: RecipeService['setImage'] = async (ownerId, id, image) => {
    const record = await findOwned(ownerId, id);
    const newPath = await storage.save('recipes', image);

    try {
      const updated = await recipes.setImagePath(id, newPath);
      await storage.remove(record.imagePath);
      return present(updated ?? record, ownerId);
    } catch (error) {
      await storage.remove(newPath);
      throw error;
    }
  };

  const removeImage: RecipeService['removeImage'] = async (ownerId, id) => {
    const record = await findOwned(ownerId, id);
    const updated = await recipes.setImagePath(id, null);
    await storage.remove(record.imagePath);
    return present(updated ?? record, ownerId);
  };

  const copy: RecipeService['copy'] = async (userId, id) => {
    const source = await findReadable(id, userId);
    const copiedImagePath = await storage.copy(source.imagePath, 'recipes');

    try {
      const created = await recipes.create(
        userId,
        {
          title: source.title,
          category: source.category,
          servings: source.servings,
          prepTimeMinutes: source.prepTimeMinutes,
          ingredients: source.ingredients,
          steps: source.steps,
          sourceUrl: source.sourceUrl,
          notes: source.notes,
          visibility: 'private',
        },
        copiedImagePath,
      );
      return await present(created, userId);
    } catch (error) {
      await storage.remove(copiedImagePath);
      throw error;
    }
  };

  const listOwnedImagePaths: RecipeService['listOwnedImagePaths'] = (ownerId) => recipes.listImagePathsByOwner(ownerId);

  return { create, listOwn, get, update, remove, setImage, removeImage, copy, listOwnedImagePaths, summarize, present };
};
