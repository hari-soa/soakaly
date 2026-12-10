import type { Database } from '../../db/pool.js';
import type { PageRequest } from '../../shared/http/pagination.js';
import { toContainsPattern, toPrefixPattern } from '../../shared/sql/like_pattern.js';
import type { UserSummarySource } from '../users/user_summary.js';

export interface UserSearchResult {
  users: UserSummarySource[];
  total: number;
}

export interface SearchRepository {
  searchUsers: (text: string, page: PageRequest) => Promise<UserSearchResult>;
}

export const createSearchRepository = (db: Database): SearchRepository => {
  const searchUsers = async (text: string, page: PageRequest) => {
    const contains = toContainsPattern(text);
    const prefix = toPrefixPattern(text);
    const exact = text.trim().toLowerCase();

    const totalResult = await db.query<{ total: number }>(
      'SELECT count(*)::int AS total FROM users WHERE username ILIKE $1 OR profile_name ILIKE $1',
      [contains],
    );
    const result = await db.query<UserSummarySource>(
      `SELECT id, username, profile_name AS "profileName", avatar_path AS "avatarPath"
       FROM users
       WHERE username ILIKE $1 OR profile_name ILIKE $1
       ORDER BY
         CASE
           WHEN username = $2 THEN 0
           WHEN username ILIKE $3 OR profile_name ILIKE $3 THEN 1
           ELSE 2
         END,
         username
       LIMIT $4 OFFSET $5`,
      [contains, exact, prefix, page.limit, page.offset],
    );
    return { users: result.rows, total: totalResult.rows[0]?.total ?? 0 };
  };

  return { searchUsers };
};
