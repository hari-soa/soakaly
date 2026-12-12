import type { RecipeInput } from '../../src/modules/recipes/recipe_types.js';

export const buildRecipeInput = (overrides: Partial<RecipeInput> = {}): RecipeInput => ({
  title: 'Chocolate cake',
  category: 'pastry',
  servings: 6,
  prepTimeMinutes: 45,
  ingredients: [
    { name: 'Dark chocolate', quantity: '200 g' },
    { name: 'Eggs', quantity: '4' },
  ],
  steps: ['Melt the chocolate.', 'Whisk the eggs.', 'Bake for 25 minutes.'],
  sourceUrl: null,
  notes: null,
  visibility: 'private',
  ...overrides,
});
