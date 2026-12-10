import { badRequest, notFound } from '../../shared/errors/app_error.js';
import { buildPage } from '../../shared/http/pagination.js';
import type { Page, PageRequest } from '../../shared/http/pagination.js';
import type { FileStorage } from '../../shared/storage/file_storage.js';
import type { FollowRepository, FollowUsersPage } from '../follows/follow_repository.js';
import type { RecipeRepository } from '../recipes/recipe_repository.js';
import type { RecipeService } from '../recipes/recipe_service.js';
import type { RecipeSummaryResponse } from '../recipes/recipe_types.js';
import type { UserRepository } from '../users/user_repository.js';
import type { UserRecord } from '../users/user_types.js';
import { toUserSummary } from '../users/user_summary.js';
import type { UserSummaryResponse } from '../users/user_summary.js';

export interface PublicProfileResponse extends UserSummaryResponse {
  followersCount: number;
  followingCount: number;
  recipesCount: number;
  isSelf: boolean;
}

export interface ProfileService {
  getProfile: (username: string, viewerId: string | null) => Promise<PublicProfileResponse>;
  listRecipes: (username: string, viewerId: string | null, page: PageRequest) => Promise<Page<RecipeSummaryResponse>>;
  follow: (viewerId: string, username: string) => Promise<void>;
  unfollow: (viewerId: string, username: string) => Promise<void>;
  listFollowers: (username: string, viewerId: string | null, page: PageRequest) => Promise<Page<UserSummaryResponse>>;
  listFollowing: (username: string, viewerId: string | null, page: PageRequest) => Promise<Page<UserSummaryResponse>>;
}

export interface ProfileServiceDependencies {
  users: UserRepository;
  follows: FollowRepository;
  recipes: RecipeRepository;
  recipeService: RecipeService;
  storage: FileStorage;
}

export const createProfileService = ({
  users,
  follows,
  recipes,
  recipeService,
  storage,
}: ProfileServiceDependencies): ProfileService => {
  const requireUser = async (username: string): Promise<UserRecord> => {
    const user = await users.findByUsername(username);
    if (!user) {
      throw notFound('User not found');
    }
    return user;
  };

  const recipeCriteriaFor = (user: UserRecord, viewerId: string | null) => ({
    ownerId: user.id,
    ...(viewerId === user.id ? {} : { visibility: 'public' as const }),
  });

  const getProfile: ProfileService['getProfile'] = async (username, viewerId) => {
    const user = await requireUser(username);
    const isSelf = viewerId === user.id;
    const [followersCount, followingCount, recipesCount, isFollowing] = await Promise.all([
      follows.countFollowers(user.id),
      follows.countFollowing(user.id),
      recipes.count(recipeCriteriaFor(user, viewerId)),
      viewerId && !isSelf ? follows.isFollowing(viewerId, user.id) : Promise.resolve(false),
    ]);

    return { ...toUserSummary(user, storage, isFollowing), followersCount, followingCount, recipesCount, isSelf };
  };

  const listRecipes: ProfileService['listRecipes'] = async (username, viewerId, page) => {
    const user = await requireUser(username);
    const { records, total } = await recipes.findPage(recipeCriteriaFor(user, viewerId), page);
    return buildPage(await recipeService.summarize(records, viewerId), total, page);
  };

  const follow: ProfileService['follow'] = async (viewerId, username) => {
    const target = await requireUser(username);
    if (target.id === viewerId) {
      throw badRequest('You cannot follow yourself');
    }
    await follows.follow(viewerId, target.id);
  };

  const unfollow: ProfileService['unfollow'] = async (viewerId, username) => {
    const target = await requireUser(username);
    await follows.unfollow(viewerId, target.id);
  };

  const presentUsers = async ({ users: listed, total }: FollowUsersPage, viewerId: string | null, page: PageRequest) => {
    const followed = await follows.findFollowedAmong(viewerId, listed.map((user) => user.id));
    const summaries = listed.map((user) => toUserSummary(user, storage, user.id !== viewerId && followed.has(user.id)));
    return buildPage(summaries, total, page);
  };

  const listFollowers: ProfileService['listFollowers'] = async (username, viewerId, page) => {
    const user = await requireUser(username);
    return presentUsers(await follows.listFollowers(user.id, page), viewerId, page);
  };

  const listFollowing: ProfileService['listFollowing'] = async (username, viewerId, page) => {
    const user = await requireUser(username);
    return presentUsers(await follows.listFollowing(user.id, page), viewerId, page);
  };

  return { getProfile, listRecipes, follow, unfollow, listFollowers, listFollowing };
};
