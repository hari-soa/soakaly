import { toContainsPattern } from '../../shared/sql/like_pattern.js';
import type { Visibility } from './recipe_types.js';

export interface RecipeCriteria {
  ownerId?: string;
  visibility?: Visibility;
  categories?: string[];
  text?: string;
}

export interface RecipeQuery {
  where: string;
  values: unknown[];
}

export const buildRecipeQuery = (criteria: RecipeCriteria): RecipeQuery => {
  const values: unknown[] = [];
  const conditions: string[] = [];

  const bind = (value: unknown): string => {
    values.push(value);
    return `$${values.length}`;
  };

  if (criteria.ownerId) {
    conditions.push(`r.owner_id = ${bind(criteria.ownerId)}`);
  }
  if (criteria.visibility) {
    conditions.push(`r.visibility = ${bind(criteria.visibility)}`);
  }
  if (criteria.categories && criteria.categories.length > 0) {
    conditions.push(`r.category_slug = ANY(${bind(criteria.categories)}::text[])`);
  }
  if (criteria.text) {
    const pattern = bind(toContainsPattern(criteria.text));
    conditions.push(
      `(r.title ILIKE ${pattern} OR EXISTS (SELECT 1 FROM jsonb_array_elements(r.ingredients) AS ingredient WHERE ingredient->>'name' ILIKE ${pattern}))`,
    );
  }

  return { where: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '', values };
};
