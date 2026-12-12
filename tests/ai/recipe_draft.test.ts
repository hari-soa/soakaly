import { describe, expect, it } from 'vitest';
import { normalizeDraft } from '../../src/modules/ai/recipe_draft.js';

const SLUGS = ['pastry', 'meal', 'other'];

const VALID = {
  title: '  Crepes  ',
  category: 'Pastry',
  servings: '4',
  prepTimeMinutes: 20.4,
  ingredients: [{ name: 'Flour', quantity: '250 g' }, 'Eggs', { name: 'Milk', quantity: 500 }],
  steps: ['Mix.', { text: 'Rest the batter.' }, 'Cook.'],
  notes: '  Rest the batter for an hour.  ',
};

describe('normalizeDraft', () => {
  it('cleans a tolerant model answer', () => {
    expect(normalizeDraft(VALID, SLUGS, 'https://example.test/crepes')).toEqual({
      title: 'Crepes',
      category: 'pastry',
      servings: 4,
      prepTimeMinutes: 20,
      ingredients: [
        { name: 'Flour', quantity: '250 g' },
        { name: 'Eggs', quantity: null },
        { name: 'Milk', quantity: '500' },
      ],
      steps: ['Mix.', 'Rest the batter.', 'Cook.'],
      sourceUrl: 'https://example.test/crepes',
      notes: 'Rest the batter for an hour.',
    });
  });

  it('keeps the notes empty when the model gives none', () => {
    const { notes: _notes, ...withoutNotes } = VALID;
    expect(normalizeDraft(withoutNotes, SLUGS, null).notes).toBeNull();
    expect(normalizeDraft({ ...VALID, notes: 42 }, SLUGS, null).notes).toBeNull();
  });

  it('falls back to other for unknown categories and nulls bad numbers', () => {
    const draft = normalizeDraft({ ...VALID, category: 'weird', servings: 'many', prepTimeMinutes: -3 }, SLUGS, null);
    expect(draft.category).toBe('other');
    expect(draft.servings).toBeNull();
    expect(draft.prepTimeMinutes).toBeNull();
    expect(draft.sourceUrl).toBeNull();
  });

  it('ignores a source url written by the model', () => {
    expect(normalizeDraft({ ...VALID, sourceUrl: 'https://evil.test' }, SLUGS, null).sourceUrl).toBeNull();
  });

  it.each([
    ['no recipe marker', { error: 'no_recipe' }],
    ['non object', 'text'],
    ['null', null],
    ['missing title', { ...VALID, title: '' }],
    ['no ingredients', { ...VALID, ingredients: [] }],
    ['no steps', { ...VALID, steps: [] }],
    ['wrong types', { ...VALID, ingredients: 'flour', steps: 'mix' }],
  ])('rejects %s', (_name, raw) => {
    expect(() => normalizeDraft(raw, SLUGS, null)).toThrowError(expect.objectContaining({ status: 422 }));
  });
});
