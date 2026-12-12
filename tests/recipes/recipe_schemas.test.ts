import { describe, expect, it } from 'vitest';
import { CATEGORY_FILTER_SCHEMA, RECIPE_INPUT_SCHEMA } from '../../src/modules/recipes/recipe_schemas.js';
import { buildRecipeInput } from '../support/recipe_fixtures.js';

describe('recipe input schema', () => {
  it('accepts a complete recipe', () => {
    expect(RECIPE_INPUT_SCHEMA.safeParse(buildRecipeInput()).success).toBe(true);
  });

  it('trims texts and turns empty quantities and missing optional fields into null', () => {
    const parsed = RECIPE_INPUT_SCHEMA.parse({
      title: '  Pancakes  ',
      category: 'meal',
      ingredients: [{ name: ' Flour ', quantity: '  ' }, { name: 'Milk' }],
      steps: ['  Mix  '],
      visibility: 'public',
    });

    expect(parsed).toEqual({
      title: 'Pancakes',
      category: 'meal',
      servings: null,
      prepTimeMinutes: null,
      ingredients: [
        { name: 'Flour', quantity: null },
        { name: 'Milk', quantity: null },
      ],
      steps: ['Mix'],
      sourceUrl: null,
      notes: null,
      visibility: 'public',
    });
  });

  it.each([
    ['a blank title', { title: '   ' }],
    ['no ingredient', { ingredients: [] }],
    ['no step', { steps: [] }],
    ['a blank step', { steps: ['  '] }],
    ['zero servings', { servings: 0 }],
    ['fractional servings', { servings: 1.5 }],
    ['negative time', { prepTimeMinutes: -1 }],
    ['an unknown visibility', { visibility: 'friends' }],
    ['a javascript source', { sourceUrl: 'javascript:alert(1)' }],
    ['a text source', { sourceUrl: 'not a url' }],
    ['too long notes', { notes: 'a'.repeat(2001) }],
  ])('refuses %s', (_label, overrides) => {
    expect(RECIPE_INPUT_SCHEMA.safeParse({ ...buildRecipeInput(), ...overrides }).success).toBe(false);
  });

  it('trims the notes and turns blank notes into null', () => {
    expect(RECIPE_INPUT_SCHEMA.parse(buildRecipeInput({ notes: '  Keep it cold.  ' })).notes).toBe('Keep it cold.');
    expect(RECIPE_INPUT_SCHEMA.parse(buildRecipeInput({ notes: '   ' })).notes).toBeNull();
  });

  it('accepts an https source', () => {
    expect(RECIPE_INPUT_SCHEMA.safeParse(buildRecipeInput({ sourceUrl: 'https://example.com/cake' })).success).toBe(true);
  });
});

describe('category filter schema', () => {
  it('splits, trims and deduplicates the slugs', () => {
    expect(CATEGORY_FILTER_SCHEMA.parse('drinks, pastry,drinks,,')).toEqual(['drinks', 'pastry']);
  });

  it('is empty without value', () => {
    expect(CATEGORY_FILTER_SCHEMA.parse(undefined)).toEqual([]);
  });
});
