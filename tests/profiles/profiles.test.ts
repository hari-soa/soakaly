import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PNG_IMAGE } from '../support/image_fixtures.js';
import { buildRecipeInput } from '../support/recipe_fixtures.js';
import { createTestContext } from '../support/test_context.js';
import type { TestContext, TestUser } from '../support/test_context.js';

let context: TestContext;
let marie: TestUser;
let ada: TestUser;
let grace: TestUser;

const follow = (user: TestUser, username: string) =>
  request(context.app).put(`/api/v1/users/${username}/follow`).set('Authorization', user.authorization);

const createRecipe = async (user: TestUser, overrides = {}) => {
  const response = await request(context.app).post('/api/v1/recipes').set('Authorization', user.authorization).send(buildRecipeInput(overrides));
  return response.body as { id: string };
};

beforeAll(async () => {
  context = await createTestContext();
});

beforeEach(async () => {
  await context.reset();
  marie = await context.createUser({ username: 'marie', profileName: 'Marie', firstName: 'Marie', lastName: 'Curie', birthDate: '1990-05-17' });
  ada = await context.createUser({ username: 'ada', profileName: 'Ada' });
  grace = await context.createUser({ username: 'grace', profileName: 'Grace' });
});

afterAll(async () => {
  await context.close();
});

describe('public profile', () => {
  it('shows only public fields to everyone', async () => {
    await request(context.app).put('/api/v1/me/avatar').set('Authorization', marie.authorization).attach('image', PNG_IMAGE, 'me.png');

    const response = await request(context.app).get('/api/v1/users/marie');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      username: 'marie',
      profileName: 'Marie',
      followersCount: 0,
      followingCount: 0,
      recipesCount: 0,
      isFollowing: false,
      isSelf: false,
    });
    expect(response.body.avatarUrl).toMatch(/^https:\/\/media\.test\/avatars\//);
    expect(response.body).not.toHaveProperty('firstName');
    expect(response.body).not.toHaveProperty('lastName');
    expect(response.body).not.toHaveProperty('birthDate');
  });

  it('marks the profile of the caller as self', async () => {
    const response = await request(context.app).get('/api/v1/users/marie').set('Authorization', marie.authorization);

    expect(response.body.isSelf).toBe(true);
    expect(response.body.isFollowing).toBe(false);
  });

  it('answers 404 for an unknown or malformed username', async () => {
    const unknown = await request(context.app).get('/api/v1/users/nobody');
    const malformed = await request(context.app).get('/api/v1/users/No Good');

    expect(unknown.status).toBe(404);
    expect(malformed.status).toBe(404);
  });

  it('counts public recipes for visitors and every recipe for the owner', async () => {
    await createRecipe(marie, { visibility: 'public' });
    await createRecipe(marie, { visibility: 'private' });

    const visitor = await request(context.app).get('/api/v1/users/marie').set('Authorization', ada.authorization);
    const owner = await request(context.app).get('/api/v1/users/marie').set('Authorization', marie.authorization);

    expect(visitor.body.recipesCount).toBe(1);
    expect(owner.body.recipesCount).toBe(2);
  });
});

describe('follow', () => {
  it('follows and unfollows, updating counts and the follow state', async () => {
    const followed = await follow(ada, 'marie');
    const afterFollow = await request(context.app).get('/api/v1/users/marie').set('Authorization', ada.authorization);
    const adaProfile = await request(context.app).get('/api/v1/users/ada');
    const unfollowed = await request(context.app).delete('/api/v1/users/marie/follow').set('Authorization', ada.authorization);
    const afterUnfollow = await request(context.app).get('/api/v1/users/marie').set('Authorization', ada.authorization);

    expect(followed.status).toBe(204);
    expect(afterFollow.body).toMatchObject({ followersCount: 1, isFollowing: true });
    expect(adaProfile.body.followingCount).toBe(1);
    expect(unfollowed.status).toBe(204);
    expect(afterUnfollow.body).toMatchObject({ followersCount: 0, isFollowing: false });
  });

  it('is idempotent in both directions', async () => {
    await follow(ada, 'marie');
    const again = await follow(ada, 'marie');
    await request(context.app).delete('/api/v1/users/marie/follow').set('Authorization', ada.authorization);
    const again2 = await request(context.app).delete('/api/v1/users/marie/follow').set('Authorization', ada.authorization);

    const profile = await request(context.app).get('/api/v1/users/marie');
    expect(again.status).toBe(204);
    expect(again2.status).toBe(204);
    expect(profile.body.followersCount).toBe(0);
  });

  it('refuses to follow yourself', async () => {
    const response = await follow(ada, 'ada');

    expect(response.status).toBe(400);
  });

  it('answers 404 for an unknown user and 401 without authentication', async () => {
    const unknown = await follow(ada, 'nobody');
    const anonymous = await request(context.app).put('/api/v1/users/marie/follow');
    const anonymousRemoval = await request(context.app).delete('/api/v1/users/marie/follow');

    expect([unknown.status, anonymous.status, anonymousRemoval.status]).toEqual([404, 401, 401]);
  });

  it('removes follows when an account is deleted', async () => {
    await follow(ada, 'marie');

    await request(context.app).delete('/api/v1/me').set('Authorization', ada.authorization);

    const profile = await request(context.app).get('/api/v1/users/marie');
    expect(profile.body.followersCount).toBe(0);
  });
});

describe('follower lists', () => {
  it('lists followers and following, most recent follow first, with the follow state of the caller', async () => {
    await follow(ada, 'marie');
    await follow(grace, 'marie');
    await follow(marie, 'ada');
    await follow(grace, 'ada');

    const followers = await request(context.app).get('/api/v1/users/marie/followers').set('Authorization', ada.authorization);
    const following = await request(context.app).get('/api/v1/users/grace/following').set('Authorization', marie.authorization);

    expect(followers.status).toBe(200);
    expect(followers.body.data.map((user: { username: string }) => user.username)).toEqual(['grace', 'ada']);
    expect(followers.body.data.map((user: { isFollowing: boolean }) => user.isFollowing)).toEqual([false, false]);
    expect(followers.body.pagination.total).toBe(2);
    expect(following.body.data.map((user: { username: string }) => user.username)).toEqual(['ada', 'marie']);
    expect(following.body.data.map((user: { isFollowing: boolean }) => user.isFollowing)).toEqual([true, false]);
  });

  it('works anonymously and paginates', async () => {
    await follow(ada, 'marie');
    await follow(grace, 'marie');

    const response = await request(context.app).get('/api/v1/users/marie/followers').query({ page: 2, limit: 1 });

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].isFollowing).toBe(false);
    expect(response.body.pagination).toEqual({ page: 2, limit: 1, total: 2, totalPages: 2 });
  });

  it('answers 404 for an unknown user', async () => {
    const followers = await request(context.app).get('/api/v1/users/nobody/followers');
    const following = await request(context.app).get('/api/v1/users/nobody/following');

    expect([followers.status, following.status]).toEqual([404, 404]);
  });
});

describe('profile recipes', () => {
  it('shows only public recipes to visitors and everything to the owner', async () => {
    await createRecipe(marie, { title: 'Public one', visibility: 'public' });
    await createRecipe(marie, { title: 'Private one', visibility: 'private' });

    const anonymous = await request(context.app).get('/api/v1/users/marie/recipes');
    const visitor = await request(context.app).get('/api/v1/users/marie/recipes').set('Authorization', ada.authorization);
    const owner = await request(context.app).get('/api/v1/users/marie/recipes').set('Authorization', marie.authorization);

    expect(anonymous.body.data.map((recipe: { title: string }) => recipe.title)).toEqual(['Public one']);
    expect(visitor.body.pagination.total).toBe(1);
    expect(owner.body.data.map((recipe: { title: string }) => recipe.title)).toEqual(['Private one', 'Public one']);
  });

  it('tells the visitor whether they follow the owner of each recipe', async () => {
    await createRecipe(marie, { visibility: 'public' });
    await follow(ada, 'marie');

    const asFollower = await request(context.app).get('/api/v1/users/marie/recipes').set('Authorization', ada.authorization);
    const asOther = await request(context.app).get('/api/v1/users/marie/recipes').set('Authorization', grace.authorization);

    expect(asFollower.body.data[0].owner.isFollowing).toBe(true);
    expect(asOther.body.data[0].owner.isFollowing).toBe(false);
  });

  it('exposes the follow state on a recipe response too', async () => {
    const { id } = await createRecipe(marie, { visibility: 'public' });
    await follow(ada, 'marie');

    const response = await request(context.app).get(`/api/v1/recipes/${id}`).set('Authorization', ada.authorization);

    expect(response.body.owner.isFollowing).toBe(true);
  });

  it('answers 404 for an unknown user', async () => {
    const response = await request(context.app).get('/api/v1/users/nobody/recipes');

    expect(response.status).toBe(404);
  });
});
