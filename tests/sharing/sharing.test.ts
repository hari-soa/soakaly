import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildRecipeInput } from '../support/recipe_fixtures.js';
import { createTestContext } from '../support/test_context.js';
import type { TestContext, TestUser } from '../support/test_context.js';

let context: TestContext;
let owner: TestUser;
let ada: TestUser;
let grace: TestUser;
let recipeId: string;

const createRecipe = async (user: TestUser, overrides = {}) => {
  const response = await request(context.app).post('/api/v1/recipes').set('Authorization', user.authorization).send(buildRecipeInput(overrides));
  return response.body.id as string;
};

const shareWith = (usernames: string[], id = recipeId, user = owner) =>
  request(context.app).post(`/api/v1/recipes/${id}/shares`).set('Authorization', user.authorization).send({ usernames });

const createLink = (id = recipeId, user = owner) =>
  request(context.app).put(`/api/v1/recipes/${id}/share-link`).set('Authorization', user.authorization);

beforeAll(async () => {
  context = await createTestContext();
});

beforeEach(async () => {
  await context.reset();
  owner = await context.createUser({ username: 'owner_name' });
  ada = await context.createUser({ username: 'ada' });
  grace = await context.createUser({ username: 'grace' });
  recipeId = await createRecipe(owner);
});

afterAll(async () => {
  await context.close();
});

describe('external share link', () => {
  it('creates a stable link built from the app url', async () => {
    const first = await createLink();
    const second = await createLink();

    expect(first.status).toBe(200);
    expect(first.body.url).toMatch(/^http:\/\/localhost:5173\/s\/[A-Za-z0-9_-]{24}$/);
    expect(second.body.url).toBe(first.body.url);
  });

  it('lets anyone open a private recipe with the link without owner only data', async () => {
    const { url } = (await createLink()).body as { url: string };
    const token = url.split('/s/')[1];

    const anonymous = await request(context.app).get(`/api/v1/shared/${token}`);
    const asOwner = await request(context.app).get(`/api/v1/shared/${token}`).set('Authorization', owner.authorization);

    expect(anonymous.status).toBe(200);
    expect(anonymous.body).toMatchObject({ title: 'Chocolate cake', visibility: 'private', isOwner: false, shareUrl: null });
    expect(asOwner.body).toMatchObject({ isOwner: true, shareUrl: url });
  });

  it('shows the link to the owner on the recipe', async () => {
    const { url } = (await createLink()).body as { url: string };

    const asOwner = await request(context.app).get(`/api/v1/recipes/${recipeId}`).set('Authorization', owner.authorization);

    expect(asOwner.body.shareUrl).toBe(url);
  });

  it('stops working once revoked and a new link is different', async () => {
    const { url } = (await createLink()).body as { url: string };
    const token = url.split('/s/')[1];

    const revoked = await request(context.app).delete(`/api/v1/recipes/${recipeId}/share-link`).set('Authorization', owner.authorization);
    const afterRevoke = await request(context.app).get(`/api/v1/shared/${token}`);
    const newLink = await createLink();

    expect(revoked.status).toBe(204);
    expect(afterRevoke.status).toBe(404);
    expect(newLink.body.url).not.toBe(url);
  });

  it('answers 404 for unknown or malformed tokens', async () => {
    const unknown = await request(context.app).get(`/api/v1/shared/${'a'.repeat(24)}`);
    const malformed = await request(context.app).get('/api/v1/shared/short');

    expect([unknown.status, malformed.status]).toEqual([404, 404]);
  });

  it('is reserved to the owner and to signed in users', async () => {
    const asStranger = await createLink(recipeId, ada);
    const revokeAsStranger = await request(context.app).delete(`/api/v1/recipes/${recipeId}/share-link`).set('Authorization', ada.authorization);
    const anonymous = await request(context.app).put(`/api/v1/recipes/${recipeId}/share-link`);

    expect([asStranger.status, revokeAsStranger.status, anonymous.status]).toEqual([404, 404, 401]);
  });

  it('dies with the recipe', async () => {
    const { url } = (await createLink()).body as { url: string };
    await request(context.app).delete(`/api/v1/recipes/${recipeId}`).set('Authorization', owner.authorization);

    const response = await request(context.app).get(`/api/v1/shared/${url.split('/s/')[1]}`);

    expect(response.status).toBe(404);
  });
});

describe('share with users', () => {
  it('shares with several users and returns every recipient', async () => {
    const response = await shareWith(['ada', 'grace']);

    expect(response.status).toBe(200);
    expect(response.body.data.map((user: { username: string }) => user.username).sort()).toEqual(['ada', 'grace']);
  });

  it('lets a recipient read a private recipe and nobody else', async () => {
    await shareWith(['ada']);
    const outsider = await context.createUser({ username: 'outsider' });

    const asRecipient = await request(context.app).get(`/api/v1/recipes/${recipeId}`).set('Authorization', ada.authorization);
    const asOutsider = await request(context.app).get(`/api/v1/recipes/${recipeId}`).set('Authorization', outsider.authorization);

    expect(asRecipient.status).toBe(200);
    expect(asRecipient.body).toMatchObject({ isOwner: false, shareUrl: null });
    expect(asOutsider.status).toBe(404);
  });

  it('does not give edit rights to a recipient', async () => {
    await shareWith(['ada']);

    const update = await request(context.app).put(`/api/v1/recipes/${recipeId}`).set('Authorization', ada.authorization).send(buildRecipeInput());
    const remove = await request(context.app).delete(`/api/v1/recipes/${recipeId}`).set('Authorization', ada.authorization);
    const reshare = await shareWith(['grace'], recipeId, ada);

    expect([update.status, remove.status, reshare.status]).toEqual([404, 404, 404]);
  });

  it('lets a recipient copy the recipe into their own library', async () => {
    await shareWith(['ada']);

    const response = await request(context.app).post(`/api/v1/recipes/${recipeId}/copy`).set('Authorization', ada.authorization);

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ isOwner: true, visibility: 'private' });
  });

  it('refuses everything when one username is unknown and shares nothing', async () => {
    const response = await shareWith(['ada', 'nobody_here']);

    const recipients = await request(context.app).get(`/api/v1/recipes/${recipeId}/shares`).set('Authorization', owner.authorization);
    expect(response.status).toBe(404);
    expect(response.body.error.details).toEqual({ usernames: ['nobody_here'] });
    expect(recipients.body.data).toEqual([]);
  });

  it('refuses to share with yourself, with nobody and with invalid usernames', async () => {
    const self = await shareWith(['owner_name']);
    const nobody = await shareWith([]);
    const invalid = await shareWith(['No Good']);

    expect([self.status, nobody.status, invalid.status]).toEqual([400, 400, 400]);
  });

  it('ignores duplicates and sharing twice', async () => {
    await shareWith(['ada', 'ada']);
    const again = await shareWith(['ada']);

    expect(again.body.data).toHaveLength(1);
  });

  it('is reserved to the owner and to signed in users', async () => {
    const asStranger = await shareWith(['grace'], recipeId, ada);
    const anonymous = await request(context.app).post(`/api/v1/recipes/${recipeId}/shares`).send({ usernames: ['ada'] });

    expect([asStranger.status, anonymous.status]).toEqual([404, 401]);
  });

  it('tells the owner which recipients they follow', async () => {
    await request(context.app).put('/api/v1/users/ada/follow').set('Authorization', owner.authorization);
    await shareWith(['ada', 'grace']);

    const response = await request(context.app).get(`/api/v1/recipes/${recipeId}/shares`).set('Authorization', owner.authorization);

    const byName = Object.fromEntries(response.body.data.map((user: { username: string; isFollowing: boolean }) => [user.username, user.isFollowing]));
    expect(byName).toEqual({ ada: true, grace: false });
  });

  it('lists the recipients to the owner only', async () => {
    await shareWith(['ada']);

    const asRecipient = await request(context.app).get(`/api/v1/recipes/${recipeId}/shares`).set('Authorization', ada.authorization);

    expect(asRecipient.status).toBe(404);
  });
});

describe('stop sharing', () => {
  it('removes the access of the user', async () => {
    await shareWith(['ada', 'grace']);

    const response = await request(context.app).delete(`/api/v1/recipes/${recipeId}/shares/ada`).set('Authorization', owner.authorization);

    const asAda = await request(context.app).get(`/api/v1/recipes/${recipeId}`).set('Authorization', ada.authorization);
    const asGrace = await request(context.app).get(`/api/v1/recipes/${recipeId}`).set('Authorization', grace.authorization);
    expect(response.status).toBe(204);
    expect(asAda.status).toBe(404);
    expect(asGrace.status).toBe(200);
  });

  it('is idempotent and refuses unknown users and strangers', async () => {
    const notShared = await request(context.app).delete(`/api/v1/recipes/${recipeId}/shares/ada`).set('Authorization', owner.authorization);
    const unknown = await request(context.app).delete(`/api/v1/recipes/${recipeId}/shares/nobody_here`).set('Authorization', owner.authorization);
    const asStranger = await request(context.app).delete(`/api/v1/recipes/${recipeId}/shares/ada`).set('Authorization', grace.authorization);

    expect([notShared.status, unknown.status, asStranger.status]).toEqual([204, 404, 404]);
  });
});

describe('shared with me', () => {
  it('lists the recipes shared with the caller, most recently shared first', async () => {
    const second = await createRecipe(owner, { title: 'Second' });
    await shareWith(['ada'], recipeId);
    await shareWith(['ada'], second);
    await createRecipe(owner, { title: 'Not shared' });

    const response = await request(context.app).get('/api/v1/recipes/shared-with-me').set('Authorization', ada.authorization);

    expect(response.status).toBe(200);
    expect(response.body.data.map((recipe: { title: string }) => recipe.title)).toEqual(['Second', 'Chocolate cake']);
    expect(response.body.data[0].owner.username).toBe('owner_name');
    expect(response.body.pagination.total).toBe(2);
  });

  it('paginates and is empty for people nothing was shared with', async () => {
    const second = await createRecipe(owner, { title: 'Second' });
    await shareWith(['ada'], recipeId);
    await shareWith(['ada'], second);

    const page = await request(context.app).get('/api/v1/recipes/shared-with-me').query({ page: 2, limit: 1 }).set('Authorization', ada.authorization);
    const empty = await request(context.app).get('/api/v1/recipes/shared-with-me').set('Authorization', grace.authorization);

    expect(page.body.data).toHaveLength(1);
    expect(page.body.pagination).toEqual({ page: 2, limit: 1, total: 2, totalPages: 2 });
    expect(empty.body.data).toEqual([]);
  });

  it('requires authentication and does not clash with recipe ids', async () => {
    const response = await request(context.app).get('/api/v1/recipes/shared-with-me');

    expect(response.status).toBe(401);
  });

  it('forgets the share when the recipient account is deleted', async () => {
    await shareWith(['ada']);
    await request(context.app).delete('/api/v1/me').set('Authorization', ada.authorization);

    const remaining = await context.db.query('SELECT 1 FROM recipe_shares');

    expect(remaining.rows).toHaveLength(0);
  });
});
