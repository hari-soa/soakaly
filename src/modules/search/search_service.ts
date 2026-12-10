import { buildPage } from '../../shared/http/pagination.js';
import type { Page, PageRequest } from '../../shared/http/pagination.js';
import type { FileStorage } from '../../shared/storage/file_storage.js';
import type { RecipeRepository } from '../recipes/recipe_repository.js';
import type { RecipeService } from '../recipes/recipe_service.js';
import type { RecipeSummaryResponse } from '../recipes/recipe_types.js';
import { toUserSummary } from '../users/user_summary.js';
import type { FollowLookup, UserSummaryResponse } from '../users/user_summary.js';
import type { SearchRepository } from './search_repository.js';

export interface SearchService {
  searchUsers: (text: string, viewerId: string | null, page: PageRequest) => Promise<Page<UserSummaryResponse>>;
  searchRecipes: (
    text: string,
    categories: string[],
    viewerId: string | null,
    page: PageRequest,
  ) => Promise<Page<RecipeSummaryResponse>>;
}

export interface SearchServiceDependencies {
  search: SearchRepository;
  recipes: RecipeRepository;
  recipeService: RecipeService;
  followLookup: FollowLookup;
  storage: FileStorage;
}

export const createSearchService = ({
  search,
  recipes,
  recipeService,
  followLookup,
  storage,
}: SearchServiceDependencies): SearchService => {
  const searchUsers: SearchService['searchUsers'] = async (text, viewerId, page) => {
    const { users, total } = await search.searchUsers(text, page);
    const followed = await followLookup(viewerId, users.map((user) => user.id));
    const summaries = users.map((user) => toUserSummary(user, storage, user.id !== viewerId && followed.has(user.id)));
    return buildPage(summaries, total, page);
  };

  const searchRecipes: SearchService['searchRecipes'] = async (text, categories, viewerId, page) => {
    const { records, total } = await recipes.findPage({ visibility: 'public', categories, text }, page);
    return buildPage(await recipeService.summarize(records, viewerId), total, page);
  };

  return { searchUsers, searchRecipes };
};
