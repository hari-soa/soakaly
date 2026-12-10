import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { JPEG_IMAGE, PNG_IMAGE, TEXT_FILE } from '../support/image_fixtures.js';
import { createTestContext } from '../support/test_context.js';
import type { TestContext } from '../support/test_context.js';

let context: TestContext;

beforeAll(async () => {
  context = await createTestContext({ env: { MAX_IMAGE_MB: '0.001' } });
});

beforeEach(async () => {
  await context.reset();
});

afterAll(async () => {
  await context.close();
});

describe('get me', () => {
  it('requires authentication', async () => {
    const response = await request(context.app).get('/api/v1/me');

    expect(response.status).toBe(401);
  });

  it('returns the private fields of the signed in user', async () => {
    const { authorization } = await context.createUser({ username: 'marie_cuisine', birthDate: '1990-05-17' });

    const response = await request(context.app).get('/api/v1/me').set('Authorization', authorization);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      username: 'marie_cuisine',
      firstName: 'Marie',
      lastName: 'Curie',
      birthDate: '1990-05-17',
      avatarUrl: null,
    });
    expect(Object.keys(response.body)).not.toContain('provider');
    expect(Object.keys(response.body)).not.toContain('providerSubject');
  });

  it('stops working once the account is deleted', async () => {
    const { authorization } = await context.createUser();
    await request(context.app).delete('/api/v1/me').set('Authorization', authorization);

    const response = await request(context.app).get('/api/v1/me').set('Authorization', authorization);

    expect(response.status).toBe(401);
  });
});

describe('update me', () => {
  it('updates the given fields only', async () => {
    const { authorization } = await context.createUser({ username: 'marie_cuisine' });

    const response = await request(context.app)
      .patch('/api/v1/me')
      .set('Authorization', authorization)
      .send({ profileName: 'Chef Marie', birthDate: '1990-05-17' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      username: 'marie_cuisine',
      profileName: 'Chef Marie',
      firstName: 'Marie',
      birthDate: '1990-05-17',
    });
  });

  it('clears the birth date with null', async () => {
    const { authorization } = await context.createUser({ birthDate: '1990-05-17' });

    const response = await request(context.app).patch('/api/v1/me').set('Authorization', authorization).send({ birthDate: null });

    expect(response.body.birthDate).toBeNull();
  });

  it('changes the username when it is free', async () => {
    const { authorization } = await context.createUser({ username: 'old_name' });

    const response = await request(context.app).patch('/api/v1/me').set('Authorization', authorization).send({ username: 'new_name' });

    expect(response.status).toBe(200);
    expect(response.body.username).toBe('new_name');
  });

  it('keeps the same username without conflict', async () => {
    const { authorization } = await context.createUser({ username: 'same_name' });

    const response = await request(context.app).patch('/api/v1/me').set('Authorization', authorization).send({ username: 'same_name' });

    expect(response.status).toBe(200);
  });

  it('refuses a username taken by someone else or reserved', async () => {
    await context.createUser({ username: 'taken_name' });
    const { authorization } = await context.createUser({ username: 'my_name' });

    const taken = await request(context.app).patch('/api/v1/me').set('Authorization', authorization).send({ username: 'taken_name' });
    const reserved = await request(context.app).patch('/api/v1/me').set('Authorization', authorization).send({ username: 'admin' });

    expect(taken.status).toBe(409);
    expect(reserved.status).toBe(409);
  });

  it('refuses an empty body and invalid values', async () => {
    const { authorization } = await context.createUser();

    const empty = await request(context.app).patch('/api/v1/me').set('Authorization', authorization).send({});
    const blankName = await request(context.app).patch('/api/v1/me').set('Authorization', authorization).send({ firstName: '   ' });

    expect(empty.status).toBe(400);
    expect(blankName.status).toBe(400);
  });
});

describe('avatar', () => {
  it('stores the image and exposes its url', async () => {
    const { authorization } = await context.createUser();

    const response = await request(context.app)
      .put('/api/v1/me/avatar')
      .set('Authorization', authorization)
      .attach('image', PNG_IMAGE, 'me.png');

    expect(response.status).toBe(200);
    expect(response.body.avatarUrl).toMatch(/^https:\/\/media\.test\/avatars\/.+\.png$/);
    expect(context.storage.files.size).toBe(1);
  });

  it('replaces the previous image', async () => {
    const { authorization } = await context.createUser();
    await request(context.app).put('/api/v1/me/avatar').set('Authorization', authorization).attach('image', PNG_IMAGE, 'one.png');

    const response = await request(context.app).put('/api/v1/me/avatar').set('Authorization', authorization).attach('image', JPEG_IMAGE, 'two.jpg');

    expect(response.body.avatarUrl).toMatch(/\.jpg$/);
    expect(context.storage.files.size).toBe(1);
  });

  it('goes back to the default photo', async () => {
    const { authorization } = await context.createUser();
    await request(context.app).put('/api/v1/me/avatar').set('Authorization', authorization).attach('image', PNG_IMAGE, 'one.png');

    const response = await request(context.app).delete('/api/v1/me/avatar').set('Authorization', authorization);

    expect(response.status).toBe(200);
    expect(response.body.avatarUrl).toBeNull();
    expect(context.storage.files.size).toBe(0);
  });

  it('refuses a missing file, a fake image and an oversized image', async () => {
    const { authorization } = await context.createUser();

    const missing = await request(context.app).put('/api/v1/me/avatar').set('Authorization', authorization).field('a', 'b');
    const fake = await request(context.app).put('/api/v1/me/avatar').set('Authorization', authorization).attach('image', TEXT_FILE, 'me.png');
    const huge = await request(context.app)
      .put('/api/v1/me/avatar')
      .set('Authorization', authorization)
      .attach('image', Buffer.concat([PNG_IMAGE, Buffer.alloc(4096)]), 'me.png');

    expect([missing.status, fake.status, huge.status]).toEqual([400, 415, 413]);
    expect(context.storage.files.size).toBe(0);
  });

  it('requires authentication', async () => {
    const response = await request(context.app).put('/api/v1/me/avatar').attach('image', PNG_IMAGE, 'me.png');

    expect(response.status).toBe(401);
  });
});

describe('delete me', () => {
  it('removes the account and its avatar file', async () => {
    const { user, authorization } = await context.createUser();
    await request(context.app).put('/api/v1/me/avatar').set('Authorization', authorization).attach('image', PNG_IMAGE, 'me.png');

    const response = await request(context.app).delete('/api/v1/me').set('Authorization', authorization);

    const remaining = await context.db.query('SELECT 1 FROM users WHERE id = $1', [user.id]);
    expect(response.status).toBe(204);
    expect(remaining.rows).toHaveLength(0);
    expect(context.storage.files.size).toBe(0);
  });
});
