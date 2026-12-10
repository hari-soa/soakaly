import type { Database } from '../../db/pool.js';

export interface Category {
  slug: string;
  label: string;
}

export interface CategoryRepository {
  list: () => Promise<Category[]>;
  exists: (slug: string) => Promise<boolean>;
}

export const createCategoryRepository = (db: Database): CategoryRepository => {
  const list = async () => {
    const result = await db.query<Category>('SELECT slug, label FROM categories ORDER BY position');
    return result.rows;
  };

  const exists = async (slug: string) => {
    const result = await db.query('SELECT 1 FROM categories WHERE slug = $1', [slug]);
    return result.rows.length > 0;
  };

  return { list, exists };
};
