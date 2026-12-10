import type { Database } from '../../db/pool.js';
import type { PageRequest } from '../../shared/http/pagination.js';
import type { FollowLookup, UserSummarySource } from '../users/user_summary.js';

const USER_SUMMARY_COLUMNS = `u.id, u.username, u.profile_name AS "profileName", u.avatar_path AS "avatarPath"`;

export interface FollowUsersPage {
  users: UserSummarySource[];
  total: number;
}

export interface FollowRepository {
  follow: (followerId: string, followeeId: string) => Promise<void>;
  unfollow: (followerId: string, followeeId: string) => Promise<void>;
  countFollowers: (userId: string) => Promise<number>;
  countFollowing: (userId: string) => Promise<number>;
  isFollowing: (followerId: string, followeeId: string) => Promise<boolean>;
  findFollowedAmong: FollowLookup;
  listFollowers: (userId: string, page: PageRequest) => Promise<FollowUsersPage>;
  listFollowing: (userId: string, page: PageRequest) => Promise<FollowUsersPage>;
}

export const createFollowRepository = (db: Database): FollowRepository => {
  const follow = async (followerId: string, followeeId: string) => {
    await db.query('INSERT INTO follows (follower_id, followee_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
      followerId,
      followeeId,
    ]);
  };

  const unfollow = async (followerId: string, followeeId: string) => {
    await db.query('DELETE FROM follows WHERE follower_id = $1 AND followee_id = $2', [followerId, followeeId]);
  };

  const count = async (column: 'follower_id' | 'followee_id', userId: string) => {
    const result = await db.query<{ total: number }>(`SELECT count(*)::int AS total FROM follows WHERE ${column} = $1`, [userId]);
    return result.rows[0]?.total ?? 0;
  };

  const countFollowers = (userId: string) => count('followee_id', userId);

  const countFollowing = (userId: string) => count('follower_id', userId);

  const isFollowing = async (followerId: string, followeeId: string) => {
    const result = await db.query('SELECT 1 FROM follows WHERE follower_id = $1 AND followee_id = $2', [followerId, followeeId]);
    return result.rows.length > 0;
  };

  const findFollowedAmong: FollowLookup = async (viewerId, userIds) => {
    if (!viewerId || userIds.length === 0) {
      return new Set();
    }
    const result = await db.query<{ followeeId: string }>(
      'SELECT followee_id AS "followeeId" FROM follows WHERE follower_id = $1 AND followee_id = ANY($2::uuid[])',
      [viewerId, userIds],
    );
    return new Set(result.rows.map((row) => row.followeeId));
  };

  const listUsers = async (
    anchorColumn: 'follower_id' | 'followee_id',
    joinColumn: 'follower_id' | 'followee_id',
    userId: string,
    page: PageRequest,
  ): Promise<FollowUsersPage> => {
    const result = await db.query<UserSummarySource>(
      `SELECT ${USER_SUMMARY_COLUMNS}
       FROM follows f
       JOIN users u ON u.id = f.${joinColumn}
       WHERE f.${anchorColumn} = $1
       ORDER BY f.created_at DESC, u.id
       LIMIT $2 OFFSET $3`,
      [userId, page.limit, page.offset],
    );
    return { users: result.rows, total: await count(anchorColumn, userId) };
  };

  const listFollowers = (userId: string, page: PageRequest) => listUsers('followee_id', 'follower_id', userId, page);

  const listFollowing = (userId: string, page: PageRequest) => listUsers('follower_id', 'followee_id', userId, page);

  return { follow, unfollow, countFollowers, countFollowing, isFollowing, findFollowedAmong, listFollowers, listFollowing };
};
