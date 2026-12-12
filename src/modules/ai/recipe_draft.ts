import { unprocessable } from '../../shared/errors/app_error.js';
import { RECIPE_CONTENT_SCHEMA } from '../recipes/recipe_schemas.js';
import type { Ingredient, RecipeContent } from '../recipes/recipe_types.js';

const MAX_TITLE_LENGTH = 120;
const MAX_INGREDIENT_NAME_LENGTH = 120;
const MAX_QUANTITY_LENGTH = 40;
const MAX_STEP_LENGTH = 2000;
const MAX_NOTES_LENGTH = 2000;
const MAX_LIST_LENGTH = 100;
const FALLBACK_CATEGORY = 'other';

const asText = (value: unknown, maxLength: number): string | null => {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim().slice(0, maxLength).trim();
  return trimmed || null;
};

const asWholeNumber = (value: unknown, minimum: number, maximum: number): number | null => {
  const parsed = typeof value === 'string' ? Number(value) : value;
  if (typeof parsed !== 'number' || !Number.isFinite(parsed)) {
    return null;
  }
  const rounded = Math.round(parsed);
  return rounded >= minimum && rounded <= maximum ? rounded : null;
};

const toIngredient = (entry: unknown): Ingredient | null => {
  if (typeof entry === 'string') {
    const name = asText(entry, MAX_INGREDIENT_NAME_LENGTH);
    return name ? { name, quantity: null } : null;
  }
  if (typeof entry === 'object' && entry !== null) {
    const { name, quantity } = entry as { name?: unknown; quantity?: unknown };
    const cleanName = asText(name, MAX_INGREDIENT_NAME_LENGTH);
    const cleanQuantity = typeof quantity === 'number' ? String(quantity) : asText(quantity, MAX_QUANTITY_LENGTH);
    return cleanName ? { name: cleanName, quantity: cleanQuantity } : null;
  }
  return null;
};

const toStep = (entry: unknown): string | null => {
  if (typeof entry === 'object' && entry !== null && 'text' in entry) {
    return asText((entry as { text: unknown }).text, MAX_STEP_LENGTH);
  }
  return asText(entry, MAX_STEP_LENGTH);
};

const asList = <T>(value: unknown, convert: (entry: unknown) => T | null): T[] =>
  Array.isArray(value)
    ? value
        .map(convert)
        .filter((entry): entry is T => entry !== null)
        .slice(0, MAX_LIST_LENGTH)
    : [];

export const normalizeDraft = (raw: unknown, categorySlugs: string[], sourceUrl: string | null): RecipeContent => {
  if (typeof raw !== 'object' || raw === null || 'error' in raw) {
    throw unprocessable('No recipe was found in this source');
  }

  const fields = raw as Record<string, unknown>;
  const category = typeof fields.category === 'string' ? fields.category.trim().toLowerCase() : '';

  const draft = {
    title: asText(fields.title, MAX_TITLE_LENGTH),
    category: categorySlugs.includes(category) ? category : FALLBACK_CATEGORY,
    servings: asWholeNumber(fields.servings, 1, 100),
    prepTimeMinutes: asWholeNumber(fields.prepTimeMinutes, 0, 10080),
    ingredients: asList(fields.ingredients, toIngredient),
    steps: asList(fields.steps, toStep),
    sourceUrl,
    notes: asText(fields.notes, MAX_NOTES_LENGTH),
  };

  const parsed = RECIPE_CONTENT_SCHEMA.safeParse(draft);
  if (!parsed.success) {
    throw unprocessable('No complete recipe was found in this source');
  }
  return parsed.data;
};
