import { z } from 'zod';

const MAX_SEARCH_TEXT_LENGTH = 100;
const MAX_CATEGORY_FILTERS = 20;
const MAX_NOTES_LENGTH = 2000;

const isWebUrl = (value: string): boolean => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

export const VISIBILITY_SCHEMA = z.enum(['private', 'public']);

const INGREDIENT_SCHEMA = z.object({
  name: z.string().trim().min(1).max(120),
  quantity: z
    .string()
    .trim()
    .max(40)
    .nullish()
    .transform((value) => value || null),
});

export const SOURCE_URL_SCHEMA = z
  .string()
  .trim()
  .max(2000)
  .refine(isWebUrl, 'Source must be an http or https url')
  .nullish()
  .transform((value) => value ?? null);

export const NOTES_SCHEMA = z
  .string()
  .trim()
  .max(MAX_NOTES_LENGTH)
  .nullish()
  .transform((value) => value || null);

export const RECIPE_CONTENT_SCHEMA = z.object({
  title: z.string().trim().min(1).max(120),
  category: z.string().min(1).max(40),
  servings: z.number().int().min(1).max(100).nullish().transform((value) => value ?? null),
  prepTimeMinutes: z.number().int().min(0).max(10080).nullish().transform((value) => value ?? null),
  ingredients: z.array(INGREDIENT_SCHEMA).min(1).max(100),
  steps: z.array(z.string().trim().min(1).max(2000)).min(1).max(100),
  sourceUrl: SOURCE_URL_SCHEMA,
  notes: NOTES_SCHEMA,
});

export const RECIPE_INPUT_SCHEMA = RECIPE_CONTENT_SCHEMA.extend({
  visibility: VISIBILITY_SCHEMA,
});

export const CATEGORY_FILTER_SCHEMA = z
  .string()
  .optional()
  .transform((value) =>
    value
      ? [...new Set(value.split(',').map((slug) => slug.trim()).filter(Boolean))].slice(0, MAX_CATEGORY_FILTERS)
      : [],
  );

export const SEARCH_TEXT_SCHEMA = z.string().trim().min(1).max(MAX_SEARCH_TEXT_LENGTH);

export const MY_RECIPES_QUERY_SCHEMA = z.object({
  category: CATEGORY_FILTER_SCHEMA,
  visibility: VISIBILITY_SCHEMA.optional(),
  q: SEARCH_TEXT_SCHEMA.optional(),
});

export const RECIPE_ID_SCHEMA = z.uuid();
