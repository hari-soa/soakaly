import type { Database } from '../../db/pool.js';
import type { UserSummarySource } from '../users/user_summary.js';

export interface ShareRepository {
  addRecipients: (recipeId: string, recipientIds: string[]) => Promise<void>;
  removeRecipient: (recipeId: string, recipientId: string) => Promise<void>;
  listRecipients: (recipeId: string) => Promise<UserSummarySource[]>;
  isSharedWith: (recipeId: string, userId: string) => Promise<boolean>;
}

export const createShareRepository = (db: Database): ShareRepository => {
  const addRecipients = async (recipeId: string, recipientIds: string[]) => {
    await db.query(
      `INSERT INTO recipe_shares (recipe_id, recipient_id)
       SELECT $1, recipient_id FROM unnest($2::uuid[]) AS recipient_id
       ON CONFLICT DO NOTHING`,
      [recipeId, recipientIds],
    );
  };

  const removeRecipient = async (recipeId: string, recipientId: string) => {
    await db.query('DELETE FROM recipe_shares WHERE recipe_id = $1 AND recipient_id = $2', [recipeId, recipientId]);
  };

  const listRecipients = async (recipeId: string) => {
    const result = await db.query<UserSummarySource>(
      `SELECT u.id, u.username, u.profile_name AS "profileName", u.avatar_path AS "avatarPath"
       FROM recipe_shares s
       JOIN users u ON u.id = s.recipient_id
       WHERE s.recipe_id = $1
       ORDER BY s.created_at, u.username`,
      [recipeId],
    );
    return result.rows;
  };

  const isSharedWith = async (recipeId: string, userId: string) => {
    const result = await db.query('SELECT 1 FROM recipe_shares WHERE recipe_id = $1 AND recipient_id = $2', [recipeId, userId]);
    return result.rows.length > 0;
  };

  return { addRecipients, removeRecipient, listRecipients, isSharedWith };
};
