import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildRecipeInput } from '../support/recipe_fixtures.js';
import { createTestContext } from '../support/test_context.js';
import type { TestContext, TestUser } from '../support/test_context.js';

let context: TestContext;
let viewer: TestUser;

const createRecipe = async (user: TestUser, overrides = {}) => {
  const response = await request(context.app).post('/api/v1/recipes').set('Authorization', user.authorization).send(buildRecipeInput(overrides));
  return response.body as { id: string };
};

const usernames = (body: { data: Array<{ username: string }> }) => body.data.map((user) => user.username);

const titles = (body: { data: Array<{ title: string }> }) => body.data.map((recipe) => recipe.title);

beforeAll(async () => {
  context = await createTestContext();
});

beforeEach(async () => {
  await context.reset();
  viewer = await context.createUser({ username: 'viewer', profileName: 'Viewer' });
});

afterAll(async () => {
  await context.close();
});

describe('search users', () => {
  beforeEach(async () => {
    await context.createUser({ username: 'marie', profileName: 'Marie Cooks', firstName: 'Secretfirst', lastName: 'Secretlast' });
    await context.createUser({ username: 'marie_pastry', profileName: 'Pastry Queen' });
    await context.createUser({ username: 'anna', profileName: 'Anna from Marie street' });
    await context.createUser({ username: 'bob', profileName: 'Bob' });
  });

  it('ranks the exact username first, then prefixes, then the rest', async () => {
    const response = await request(context.app).get('/api/v1/search/users').query({ q: 'marie' });

    expect(response.status).toBe(200);
    expect(usernames(response.body)).toEqual(['marie', 'marie_pastry', 'anna']);
    expect(response.body.pagination.total).toBe(3);
  });

  it('matches the profile name without case sensitivity', async () => {
    const response = await request(context.app).get('/api/v1/search/users').query({ q: 'PASTRY' });

    expect(usernames(response.body)).toEqual(['marie_pastry']);
  });

  it('never matches private fields', async () => {
    const byFirstName = await request(context.app).get('/api/v1/search/users').query({ q: 'Secretfirst' });
    const byLastName = await request(context.app).get('/api/v1/search/users').query({ q: 'Secretlast' });

    expect(byFirstName.body.data).toEqual([]);
    expect(byLastName.body.data).toEqual([]);
  });

  it('does not treat wildcard characters as wildcards', async () => {
    const percent = await request(context.app).get('/api/v1/search/users').query({ q: '%' });
    const underscore = await request(context.app).get('/api/v1/search/users').query({ q: 'm_r' });

    expect(percent.body.data).toEqual([]);
    expect(underscore.body.data).toEqual([]);
  });

  it('tells whether the caller follows each result', async () => {
    await request(context.app).put('/api/v1/users/marie/follow').set('Authorization', viewer.authorization);

    const response = await request(context.app).get('/api/v1/search/users').query({ q: 'marie' }).set('Authorization', viewer.authorization);

    expect(response.body.data.map((user: { isFollowing: boolean }) => user.isFollowing)).toEqual([true, false, false]);
  });

  it('paginates', async () => {
    const response = await request(context.app).get('/api/v1/search/users').query({ q: 'marie', page: 2, limit: 2 });

    expect(usernames(response.body)).toEqual(['anna']);
    expect(response.body.pagination).toEqual({ page: 2, limit: 2, total: 3, totalPages: 2 });
  });

  it('refuses a missing, blank or too long query', async () => {
    const missing = await request(context.app).get('/api/v1/search/users');
    const blank = await request(context.app).get('/api/v1/search/users').query({ q: '   ' });
    const tooLong = await request(context.app).get('/api/v1/search/users').query({ q: 'a'.repeat(101) });

    expect([missing.status, blank.status, tooLong.status]).toEqual([400, 400, 400]);
  });
});

describe('search recipes', () => {
  let owner: TestUser;

  beforeEach(async () => {
    owner = await context.createUser({ username: 'owner_name' });
    await createRecipe(owner, { title: 'Chocolate cake', visibility: 'public', category: 'pastry' });
    await createRecipe(owner, { title: 'Hot chocolate', visibility: 'public', category: 'drinks' });
    await createRecipe(owner, { title: 'Secret chocolate mousse', visibility: 'private', category: 'dessert' });
    await createRecipe(owner, {
      title: 'Pancakes',
      visibility: 'public',
      category: 'meal',
      ingredients: [{ name: 'Dark chocolate chips', quantity: '50 g' }],
    });
  });

  it('finds public recipes by title or ingredient, newest first, and never private ones', async () => {
    const response = await request(context.app).get('/api/v1/search/recipes').query({ q: 'chocolate' });

    expect(response.status).toBe(200);
    expect(titles(response.body)).toEqual(['Pancakes', 'Hot chocolate', 'Chocolate cake']);
    expect(response.body.data[0].owner.username).toBe('owner_name');
  });

  it('does not find a private recipe even for its owner', async () => {
    const response = await request(context.app).get('/api/v1/search/recipes').query({ q: 'mousse' }).set('Authorization', owner.authorization);

    expect(response.body.data).toEqual([]);
  });

  it('filters by category', async () => {
    const one = await request(context.app).get('/api/v1/search/recipes').query({ q: 'chocolate', category: 'drinks' });
    const several = await request(context.app).get('/api/v1/search/recipes').query({ q: 'chocolate', category: 'drinks,pastry' });

    expect(titles(one.body)).toEqual(['Hot chocolate']);
    expect(titles(several.body)).toEqual(['Hot chocolate', 'Chocolate cake']);
  });

  it('tells whether the caller follows the owner', async () => {
    await request(context.app).put('/api/v1/users/owner_name/follow').set('Authorization', viewer.authorization);

    const asFollower = await request(context.app).get('/api/v1/search/recipes').query({ q: 'cake' }).set('Authorization', viewer.authorization);
    const anonymous = await request(context.app).get('/api/v1/search/recipes').query({ q: 'cake' });

    expect(asFollower.body.data[0].owner.isFollowing).toBe(true);
    expect(anonymous.body.data[0].owner.isFollowing).toBe(false);
  });

  it('refuses a missing query', async () => {
    const response = await request(context.app).get('/api/v1/search/recipes');

    expect(response.status).toBe(400);
  });
});

describe('rate limit', () => {
  it('answers 429 after too many searches from the same address', async () => {
    const statuses: number[] = [];

    for (let attempt = 0; attempt < 61; attempt += 1) {
      const response = await request(context.app).get('/api/v1/search/users').query({ q: 'a' });
      statuses.push(response.status);
    }

    expect(statuses.slice(0, 60).every((status) => status === 200)).toBe(true);
    expect(statuses[60]).toBe(429);
  });
});
