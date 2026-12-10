import { describe, expect, it } from 'vitest';
import { buildRecipeQuery } from '../../src/modules/recipes/recipe_query.js';

describe('recipe query', () => {
  it('has no condition without criteria', () => {
    expect(buildRecipeQuery({})).toEqual({ where: '', values: [] });
  });

  it('binds every criterion in order', () => {
    const query = buildRecipeQuery({ ownerId: 'owner-1', visibility: 'public', categories: ['pastry', 'drinks'] });

    expect(query.where).toBe('WHERE r.owner_id = $1 AND r.visibility = $2 AND r.category_slug = ANY($3::text[])');
    expect(query.values).toEqual(['owner-1', 'public', ['pastry', 'drinks']]);
  });

  it('ignores an empty category list', () => {
    expect(buildRecipeQuery({ categories: [] }).where).toBe('');
  });

  it('searches the title and the ingredient names with an escaped pattern', () => {
    const query = buildRecipeQuery({ text: '100%' });

    expect(query.values).toEqual(['%100\\%%']);
    expect(query.where).toContain('r.title ILIKE $1');
    expect(query.where).toContain("ingredient->>'name' ILIKE $1");
  });
});
