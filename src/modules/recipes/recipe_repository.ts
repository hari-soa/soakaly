import type { Database } from '../../db/pool.js';
import type { PageRequest } from '../../shared/http/pagination.js';
import { buildRecipeQuery } from './recipe_query.js';
import type { RecipeCriteria } from './recipe_query.js';
import type { RecipeContent, RecipeInput, RecipeRecord } from './recipe_types.js';

const RECIPE_SELECT = `
  SELECT
    r.id,
    r.title,
    r.category_slug AS category,
    r.servings,
    r.prep_time_minutes AS "prepTimeMinutes",
    r.ingredients,
    r.steps,
    r.image_path AS "imagePath",
    r.source_url AS "sourceUrl",
    r.notes,
    r.visibility,
    r.share_token AS "shareToken",
    r.created_at AS "createdAt",
    r.updated_at AS "updatedAt",
    r.owner_id AS "ownerId",
    u.username AS "ownerUsername",
    u.profile_name AS "ownerProfileName",
    u.avatar_path AS "ownerAvatarPath"
  FROM recipes r
  JOIN users u ON u.id = r.owner_id
`;

const NEWEST_FIRST = 'ORDER BY r.created_at DESC, r.id DESC';

export interface RecipePageResult {
  records: RecipeRecord[];
  total: number;
}

export interface RecipeRepository {
  create: (ownerId: string, input: RecipeInput, imagePath?: string | null) => Promise<RecipeRecord>;
  findById: (id: string) => Promise<RecipeRecord | null>;
  replace: (id: string, input: RecipeInput) => Promise<RecipeRecord | null>;
  setImagePath: (id: string, imagePath: string | null) => Promise<RecipeRecord | null>;
  remove: (id: string) => Promise<void>;
  findPage: (criteria: RecipeCriteria, page: PageRequest) => Promise<RecipePageResult>;
  count: (criteria: RecipeCriteria) => Promise<number>;
  findByShareToken: (token: string) => Promise<RecipeRecord | null>;
  ensureShareToken: (id: string, candidateToken: string) => Promise<string>;
  clearShareToken: (id: string) => Promise<void>;
  findSharedWithUser: (userId: string, page: PageRequest) => Promise<RecipePageResult>;
  listImagePathsByOwner: (ownerId: string) => Promise<string[]>;
}

const serializeContent = (content: RecipeContent) => [
  content.title,
  content.category,
  content.servings,
  content.prepTimeMinutes,
  JSON.stringify(content.ingredients),
  JSON.stringify(content.steps),
  content.sourceUrl,
  content.notes,
];

export const createRecipeRepository = (db: Database): RecipeRepository => {
  const findById = async (id: string) => {
    const result = await db.query<RecipeRecord>(`${RECIPE_SELECT} WHERE r.id = $1`, [id]);
    return result.rows[0] ?? null;
  };

  const create = async (ownerId: string, input: RecipeInput, imagePath: string | null = null) => {
    const result = await db.query<{ id: string }>(
      `INSERT INTO recipes
         (owner_id, title, category_slug, servings, prep_time_minutes, ingredients, steps, source_url, notes, visibility, image_path)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11)
       RETURNING id`,
      [ownerId, ...serializeContent(input), input.visibility, imagePath],
    );
    return (await findById((result.rows[0] as { id: string }).id)) as RecipeRecord;
  };

  const replace = async (id: string, input: RecipeInput) => {
    const result = await db.query(
      `UPDATE recipes
       SET title = $2, category_slug = $3, servings = $4, prep_time_minutes = $5,
           ingredients = $6::jsonb, steps = $7::jsonb, source_url = $8, notes = $9, visibility = $10, updated_at = now()
       WHERE id = $1`,
      [id, ...serializeContent(input), input.visibility],
    );
    return result.rowCount ? findById(id) : null;
  };

  const setImagePath = async (id: string, imagePath: string | null) => {
    const result = await db.query('UPDATE recipes SET image_path = $2, updated_at = now() WHERE id = $1', [id, imagePath]);
    return result.rowCount ? findById(id) : null;
  };

  const remove = async (id: string) => {
    await db.query('DELETE FROM recipes WHERE id = $1', [id]);
  };

  const count = async (criteria: RecipeCriteria) => {
    const { where, values } = buildRecipeQuery(criteria);
    const result = await db.query<{ total: number }>(`SELECT count(*)::int AS total FROM recipes r ${where}`, values);
    return result.rows[0]?.total ?? 0;
  };

  const findPage = async (criteria: RecipeCriteria, page: PageRequest) => {
    const { where, values } = buildRecipeQuery(criteria);
    const total = await count(criteria);
    const limitPlaceholder = `$${values.length + 1}`;
    const offsetPlaceholder = `$${values.length + 2}`;
    const result = await db.query<RecipeRecord>(
      `${RECIPE_SELECT} ${where} ${NEWEST_FIRST} LIMIT ${limitPlaceholder} OFFSET ${offsetPlaceholder}`,
      [...values, page.limit, page.offset],
    );
    return { records: result.rows, total };
  };

  const findByShareToken = async (token: string) => {
    const result = await db.query<RecipeRecord>(`${RECIPE_SELECT} WHERE r.share_token = $1`, [token]);
    return result.rows[0] ?? null;
  };

  const ensureShareToken = async (id: string, candidateToken: string) => {
    const result = await db.query<{ shareToken: string }>(
      'UPDATE recipes SET share_token = COALESCE(share_token, $2) WHERE id = $1 RETURNING share_token AS "shareToken"',
      [id, candidateToken],
    );
    return (result.rows[0] as { shareToken: string }).shareToken;
  };

  const clearShareToken = async (id: string) => {
    await db.query('UPDATE recipes SET share_token = NULL WHERE id = $1', [id]);
  };

  const findSharedWithUser = async (userId: string, page: PageRequest) => {
    const totalResult = await db.query<{ total: number }>(
      'SELECT count(*)::int AS total FROM recipe_shares WHERE recipient_id = $1',
      [userId],
    );
    const result = await db.query<RecipeRecord>(
      `${RECIPE_SELECT}
       JOIN recipe_shares s ON s.recipe_id = r.id
       WHERE s.recipient_id = $1
       ORDER BY s.created_at DESC, r.id DESC
       LIMIT $2 OFFSET $3`,
      [userId, page.limit, page.offset],
    );
    return { records: result.rows, total: totalResult.rows[0]?.total ?? 0 };
  };

  const listImagePathsByOwner = async (ownerId: string) => {
    const result = await db.query<{ imagePath: string }>(
      'SELECT image_path AS "imagePath" FROM recipes WHERE owner_id = $1 AND image_path IS NOT NULL',
      [ownerId],
    );
    return result.rows.map((row) => row.imagePath);
  };

  return {
    create,
    findById,
    replace,
    setImagePath,
    remove,
    findPage,
    count,
    findByShareToken,
    ensureShareToken,
    clearShareToken,
    findSharedWithUser,
    listImagePathsByOwner,
  };
};
