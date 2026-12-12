import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { JPEG_IMAGE, PNG_IMAGE, TEXT_FILE } from '../support/image_fixtures.js';
import { buildRecipeInput } from '../support/recipe_fixtures.js';
import { createTestContext } from '../support/test_context.js';
import type { TestContext, TestUser } from '../support/test_context.js';

let context: TestContext;
let owner: TestUser;
let stranger: TestUser;

const createRecipe = async (user: TestUser, overrides = {}) => {
  const response = await request(context.app).post('/api/v1/recipes').set('Authorization', user.authorization).send(buildRecipeInput(overrides));
  return response.body as { id: string };
};

beforeAll(async () => {
  context = await createTestContext();
});

beforeEach(async () => {
  await context.reset();
  owner = await context.createUser({ username: 'owner_name' });
  stranger = await context.createUser({ username: 'stranger_name' });
});

afterAll(async () => {
  await context.close();
});

describe('categories', () => {
  it('lists the fixed categories in display order without authentication', async () => {
    const response = await request(context.app).get('/api/v1/categories');

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(10);
    expect(response.body.data.slice(0, 4)).toEqual([
      { slug: 'drinks', label: 'Drinks' },
      { slug: 'pastry', label: 'Pastry' },
      { slug: 'viennoiserie', label: 'Viennoiserie' },
      { slug: 'meal', label: 'Meal' },
    ]);
  });
});

describe('create recipe', () => {
  it('creates a recipe owned by the caller', async () => {
    const response = await request(context.app).post('/api/v1/recipes').set('Authorization', owner.authorization).send(buildRecipeInput());

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      title: 'Chocolate cake',
      category: 'pastry',
      servings: 6,
      prepTimeMinutes: 45,
      visibility: 'private',
      imageUrl: null,
      sourceUrl: null,
      notes: null,
      isOwner: true,
      shareUrl: null,
      owner: { username: 'owner_name', isFollowing: false },
    });
    expect(response.body.ingredients).toHaveLength(2);
    expect(response.body.steps).toHaveLength(3);
  });

  it('keeps the optional notes', async () => {
    const response = await request(context.app)
      .post('/api/v1/recipes')
      .set('Authorization', owner.authorization)
      .send(buildRecipeInput({ notes: 'Better the next day.' }));

    expect(response.status).toBe(201);
    expect(response.body.notes).toBe('Better the next day.');
  });

  it('accepts a recipe without the notes field', async () => {
    const { notes: _notes, ...withoutNotes } = buildRecipeInput();
    const response = await request(context.app).post('/api/v1/recipes').set('Authorization', owner.authorization).send(withoutNotes);

    expect(response.status).toBe(201);
    expect(response.body.notes).toBeNull();
  });

  it('requires authentication', async () => {
    const response = await request(context.app).post('/api/v1/recipes').send(buildRecipeInput());

    expect(response.status).toBe(401);
  });

  it('refuses an unknown category and reports it', async () => {
    const response = await request(context.app)
      .post('/api/v1/recipes')
      .set('Authorization', owner.authorization)
      .send(buildRecipeInput({ category: 'soup' }));

    expect(response.status).toBe(400);
    expect(response.body.error.details).toEqual({ category: 'soup' });
  });

  it('refuses invalid content', async () => {
    const response = await request(context.app)
      .post('/api/v1/recipes')
      .set('Authorization', owner.authorization)
      .send(buildRecipeInput({ ingredients: [], sourceUrl: 'javascript:alert(1)' }));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('get recipe', () => {
  it('returns a private recipe to its owner only', async () => {
    const { id } = await createRecipe(owner);

    const asOwner = await request(context.app).get(`/api/v1/recipes/${id}`).set('Authorization', owner.authorization);
    const asStranger = await request(context.app).get(`/api/v1/recipes/${id}`).set('Authorization', stranger.authorization);
    const asAnonymous = await request(context.app).get(`/api/v1/recipes/${id}`);

    expect(asOwner.status).toBe(200);
    expect(asStranger.status).toBe(404);
    expect(asAnonymous.status).toBe(404);
  });

  it('returns a public recipe to everyone without owner only data', async () => {
    const { id } = await createRecipe(owner, { visibility: 'public' });

    const anonymous = await request(context.app).get(`/api/v1/recipes/${id}`);
    const asStranger = await request(context.app).get(`/api/v1/recipes/${id}`).set('Authorization', stranger.authorization);

    expect(anonymous.status).toBe(200);
    expect(anonymous.body.isOwner).toBe(false);
    expect(anonymous.body.shareUrl).toBeNull();
    expect(asStranger.body.isOwner).toBe(false);
  });

  it('answers 404 for an unknown or malformed id', async () => {
    const unknown = await request(context.app).get('/api/v1/recipes/6f1c8f5e-3c6f-4b8e-9a6d-0d4a5f0a1b2c');
    const malformed = await request(context.app).get('/api/v1/recipes/not-a-uuid');

    expect(unknown.status).toBe(404);
    expect(malformed.status).toBe(404);
  });
});

describe('list my recipes', () => {
  it('lists only the recipes of the caller, newest first', async () => {
    await createRecipe(owner, { title: 'First' });
    await createRecipe(owner, { title: 'Second' });
    await createRecipe(stranger, { title: 'Other' });

    const response = await request(context.app).get('/api/v1/recipes').set('Authorization', owner.authorization);

    expect(response.status).toBe(200);
    expect(response.body.data.map((recipe: { title: string }) => recipe.title)).toEqual(['Second', 'First']);
    expect(response.body.pagination).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 });
    expect(response.body.data[0]).not.toHaveProperty('ingredients');
  });

  it('filters by one or several categories', async () => {
    await createRecipe(owner, { title: 'Cake', category: 'pastry' });
    await createRecipe(owner, { title: 'Lemonade', category: 'drinks' });
    await createRecipe(owner, { title: 'Stew', category: 'meal' });

    const one = await request(context.app).get('/api/v1/recipes').query({ category: 'drinks' }).set('Authorization', owner.authorization);
    const several = await request(context.app).get('/api/v1/recipes').query({ category: 'drinks,pastry' }).set('Authorization', owner.authorization);

    expect(one.body.data.map((recipe: { title: string }) => recipe.title)).toEqual(['Lemonade']);
    expect(several.body.pagination.total).toBe(2);
  });

  it('filters by visibility', async () => {
    await createRecipe(owner, { title: 'Hidden' });
    await createRecipe(owner, { title: 'Shown', visibility: 'public' });

    const response = await request(context.app).get('/api/v1/recipes').query({ visibility: 'public' }).set('Authorization', owner.authorization);

    expect(response.body.data.map((recipe: { title: string }) => recipe.title)).toEqual(['Shown']);
  });

  it('searches the title and the ingredient names', async () => {
    await createRecipe(owner, { title: 'Chocolate cake' });
    await createRecipe(owner, { title: 'Pancakes', ingredients: [{ name: 'Maple syrup', quantity: null }] });

    const byTitle = await request(context.app).get('/api/v1/recipes').query({ q: 'CHOCO' }).set('Authorization', owner.authorization);
    const byIngredient = await request(context.app).get('/api/v1/recipes').query({ q: 'maple' }).set('Authorization', owner.authorization);
    const wildcard = await request(context.app).get('/api/v1/recipes').query({ q: '%' }).set('Authorization', owner.authorization);

    expect(byTitle.body.data.map((recipe: { title: string }) => recipe.title)).toEqual(['Chocolate cake']);
    expect(byIngredient.body.data.map((recipe: { title: string }) => recipe.title)).toEqual(['Pancakes']);
    expect(wildcard.body.data).toHaveLength(0);
  });

  it('paginates', async () => {
    for (const title of ['A', 'B', 'C']) {
      await createRecipe(owner, { title });
    }

    const response = await request(context.app).get('/api/v1/recipes').query({ page: 2, limit: 2 }).set('Authorization', owner.authorization);

    expect(response.body.data.map((recipe: { title: string }) => recipe.title)).toEqual(['A']);
    expect(response.body.pagination).toEqual({ page: 2, limit: 2, total: 3, totalPages: 2 });
  });

  it('requires authentication and a valid page size', async () => {
    const anonymous = await request(context.app).get('/api/v1/recipes');
    const tooBig = await request(context.app).get('/api/v1/recipes').query({ limit: 500 }).set('Authorization', owner.authorization);

    expect(anonymous.status).toBe(401);
    expect(tooBig.status).toBe(400);
  });
});

describe('update recipe', () => {
  it('replaces the content for the owner', async () => {
    const { id } = await createRecipe(owner);

    const response = await request(context.app)
      .put(`/api/v1/recipes/${id}`)
      .set('Authorization', owner.authorization)
      .send(buildRecipeInput({ title: 'Better cake', visibility: 'public', servings: null, notes: 'Use dark chocolate.' }));

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ title: 'Better cake', visibility: 'public', servings: null, notes: 'Use dark chocolate.' });
  });

  it('answers 404 to someone else and keeps the recipe untouched', async () => {
    const { id } = await createRecipe(owner, { visibility: 'public' });

    const response = await request(context.app)
      .put(`/api/v1/recipes/${id}`)
      .set('Authorization', stranger.authorization)
      .send(buildRecipeInput({ title: 'Stolen' }));

    const stored = await request(context.app).get(`/api/v1/recipes/${id}`);
    expect(response.status).toBe(404);
    expect(stored.body.title).toBe('Chocolate cake');
  });

  it('refuses an unknown category', async () => {
    const { id } = await createRecipe(owner);

    const response = await request(context.app)
      .put(`/api/v1/recipes/${id}`)
      .set('Authorization', owner.authorization)
      .send(buildRecipeInput({ category: 'soup' }));

    expect(response.status).toBe(400);
  });
});

describe('delete recipe', () => {
  it('deletes the recipe and its picture for the owner', async () => {
    const { id } = await createRecipe(owner);
    await request(context.app).put(`/api/v1/recipes/${id}/image`).set('Authorization', owner.authorization).attach('image', PNG_IMAGE, 'poster.png');

    const response = await request(context.app).delete(`/api/v1/recipes/${id}`).set('Authorization', owner.authorization);

    const stored = await request(context.app).get(`/api/v1/recipes/${id}`).set('Authorization', owner.authorization);
    expect(response.status).toBe(204);
    expect(stored.status).toBe(404);
    expect(context.storage.files.size).toBe(0);
  });

  it('answers 404 to someone else and keeps the recipe', async () => {
    const { id } = await createRecipe(owner, { visibility: 'public' });

    const response = await request(context.app).delete(`/api/v1/recipes/${id}`).set('Authorization', stranger.authorization);

    expect(response.status).toBe(404);
    expect((await request(context.app).get(`/api/v1/recipes/${id}`)).status).toBe(200);
  });
});

describe('recipe picture', () => {
  it('stores, replaces and removes the picture', async () => {
    const { id } = await createRecipe(owner);

    const first = await request(context.app).put(`/api/v1/recipes/${id}/image`).set('Authorization', owner.authorization).attach('image', PNG_IMAGE, 'one.png');
    const second = await request(context.app).put(`/api/v1/recipes/${id}/image`).set('Authorization', owner.authorization).attach('image', JPEG_IMAGE, 'two.jpg');
    const filesAfterReplace = context.storage.files.size;
    const removed = await request(context.app).delete(`/api/v1/recipes/${id}/image`).set('Authorization', owner.authorization);

    expect(first.body.imageUrl).toMatch(/^https:\/\/media\.test\/recipes\/.+\.png$/);
    expect(second.body.imageUrl).toMatch(/\.jpg$/);
    expect(filesAfterReplace).toBe(1);
    expect(removed.body.imageUrl).toBeNull();
    expect(context.storage.files.size).toBe(0);
  });

  it('refuses someone else, a fake image and a missing file', async () => {
    const { id } = await createRecipe(owner);

    const asStranger = await request(context.app).put(`/api/v1/recipes/${id}/image`).set('Authorization', stranger.authorization).attach('image', PNG_IMAGE, 'one.png');
    const fake = await request(context.app).put(`/api/v1/recipes/${id}/image`).set('Authorization', owner.authorization).attach('image', TEXT_FILE, 'one.png');
    const missing = await request(context.app).put(`/api/v1/recipes/${id}/image`).set('Authorization', owner.authorization).field('a', 'b');
    const strangerRemoval = await request(context.app).delete(`/api/v1/recipes/${id}/image`).set('Authorization', stranger.authorization);

    expect([asStranger.status, fake.status, missing.status, strangerRemoval.status]).toEqual([404, 415, 400, 404]);
    expect(context.storage.files.size).toBe(0);
  });
});

describe('copy recipe', () => {
  it('copies a public recipe into a private recipe of the caller with its picture', async () => {
    const { id } = await createRecipe(owner, { visibility: 'public', sourceUrl: 'https://example.com/cake', notes: 'Serve warm.' });
    await request(context.app).put(`/api/v1/recipes/${id}/image`).set('Authorization', owner.authorization).attach('image', PNG_IMAGE, 'poster.png');

    const response = await request(context.app).post(`/api/v1/recipes/${id}/copy`).set('Authorization', stranger.authorization);

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      title: 'Chocolate cake',
      visibility: 'private',
      sourceUrl: 'https://example.com/cake',
      notes: 'Serve warm.',
      isOwner: true,
      owner: { username: 'stranger_name' },
    });
    expect(response.body.id).not.toBe(id);
    expect(context.storage.files.size).toBe(2);
  });

  it('does not copy a private recipe of someone else', async () => {
    const { id } = await createRecipe(owner);

    const response = await request(context.app).post(`/api/v1/recipes/${id}/copy`).set('Authorization', stranger.authorization);

    expect(response.status).toBe(404);
  });

  it('requires authentication', async () => {
    const { id } = await createRecipe(owner, { visibility: 'public' });

    const response = await request(context.app).post(`/api/v1/recipes/${id}/copy`);

    expect(response.status).toBe(401);
  });
});

describe('account deletion', () => {
  it('removes the recipes and the pictures of the account', async () => {
    const { id } = await createRecipe(owner);
    await request(context.app).put(`/api/v1/recipes/${id}/image`).set('Authorization', owner.authorization).attach('image', PNG_IMAGE, 'poster.png');

    await request(context.app).delete('/api/v1/me').set('Authorization', owner.authorization);

    const remaining = await context.db.query('SELECT 1 FROM recipes WHERE id = $1', [id]);
    expect(remaining.rows).toHaveLength(0);
    expect(context.storage.files.size).toBe(0);
  });
});
