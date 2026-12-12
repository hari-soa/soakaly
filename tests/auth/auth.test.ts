import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildFakeIdToken } from '../support/fake_identity_verifier.js';
import { createTestContext } from '../support/test_context.js';
import type { TestContext } from '../support/test_context.js';

let context: TestContext;

const REGISTRATION = { username: 'marie_cuisine', firstName: 'Marie', lastName: 'Curie' };

const startRegistration = async (subject = 'g-1', firstName = 'Marie', lastName = 'Curie') => {
  const response = await request(context.app)
    .post('/api/v1/auth/google')
    .send({ idToken: buildFakeIdToken(subject, firstName, lastName) });
  return response.body.registrationToken as string;
};

beforeAll(async () => {
  context = await createTestContext();
});

beforeEach(async () => {
  await context.reset();
});

afterAll(async () => {
  await context.close();
});

describe('sign in', () => {
  it('asks for a registration when the account does not exist', async () => {
    const response = await request(context.app)
      .post('/api/v1/auth/google')
      .send({ idToken: buildFakeIdToken('g-1', 'Marie', 'Curie') });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('registration_required');
    expect(response.body.prefill).toEqual({ firstName: 'Marie', lastName: 'Curie' });
    expect(typeof response.body.registrationToken).toBe('string');
  });

  it('opens a session when the account exists', async () => {
    const registrationToken = await startRegistration();
    await request(context.app).post('/api/v1/auth/register').send({ registrationToken, ...REGISTRATION });

    const response = await request(context.app).post('/api/v1/auth/google').send({ idToken: buildFakeIdToken('g-1') });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('authenticated');
    expect(response.body.user.username).toBe('marie_cuisine');
    expect(typeof response.body.token).toBe('string');
  });

  it('keeps the same subject of two providers as two accounts', async () => {
    const registrationToken = await startRegistration('shared-subject');
    await request(context.app).post('/api/v1/auth/register').send({ registrationToken, ...REGISTRATION });

    const response = await request(context.app).post('/api/v1/auth/apple').send({ idToken: buildFakeIdToken('shared-subject') });

    expect(response.body.status).toBe('registration_required');
  });

  it('uses the names sent with an Apple sign in to prefill the registration', async () => {
    const response = await request(context.app)
      .post('/api/v1/auth/apple')
      .send({ idToken: buildFakeIdToken('a-1'), firstName: 'Ada', lastName: 'Lovelace' });

    expect(response.body.prefill).toEqual({ firstName: 'Ada', lastName: 'Lovelace' });
  });

  it('refuses an invalid identity token', async () => {
    const response = await request(context.app).post('/api/v1/auth/google').send({ idToken: 'garbage' });

    expect(response.status).toBe(401);
  });

  it('refuses a body without identity token', async () => {
    const response = await request(context.app).post('/api/v1/auth/google').send({});

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('register', () => {
  it('creates the account and defaults the profile name to the first name', async () => {
    const registrationToken = await startRegistration();

    const response = await request(context.app)
      .post('/api/v1/auth/register')
      .send({ registrationToken, ...REGISTRATION, birthDate: '1990-05-17' });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe('authenticated');
    expect(response.body.user).toMatchObject({
      username: 'marie_cuisine',
      profileName: 'Marie',
      firstName: 'Marie',
      lastName: 'Curie',
      birthDate: '1990-05-17',
      avatarUrl: null,
    });

    const me = await request(context.app).get('/api/v1/me').set('Authorization', `Bearer ${response.body.token}`);
    expect(me.status).toBe(200);
  });

  it('keeps a profile name chosen by the person', async () => {
    const registrationToken = await startRegistration();

    const response = await request(context.app)
      .post('/api/v1/auth/register')
      .send({ registrationToken, ...REGISTRATION, profileName: 'Chef Marie' });

    expect(response.body.user.profileName).toBe('Chef Marie');
  });

  it('refuses a username that is already taken', async () => {
    await context.createUser({ username: 'marie_cuisine' });
    const registrationToken = await startRegistration('g-2');

    const response = await request(context.app).post('/api/v1/auth/register').send({ registrationToken, ...REGISTRATION });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CONFLICT');
  });

  it('refuses a reserved username', async () => {
    const registrationToken = await startRegistration();

    const response = await request(context.app).post('/api/v1/auth/register').send({ registrationToken, ...REGISTRATION, username: 'admin' });

    expect(response.status).toBe(409);
  });

  it('signs in the existing account when the same identity registers again', async () => {
    const registrationToken = await startRegistration();
    const first = await request(context.app).post('/api/v1/auth/register').send({ registrationToken, ...REGISTRATION });

    const second = await request(context.app)
      .post('/api/v1/auth/register')
      .send({ registrationToken, ...REGISTRATION, username: 'another_name' });

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.status).toBe('authenticated');
    expect(second.body.user.id).toBe(first.body.user.id);
    expect(second.body.user.username).toBe(REGISTRATION.username);
    expect(await request(context.app).get('/api/v1/auth/username-availability').query({ username: 'another_name' })).toMatchObject({
      body: { available: true },
    });
  });

  it('keeps refusing a username that belongs to another account', async () => {
    const firstToken = await startRegistration();
    await request(context.app).post('/api/v1/auth/register').send({ registrationToken: firstToken, ...REGISTRATION });
    const otherToken = await startRegistration('g-2', 'Pierre', 'Curie');

    const response = await request(context.app).post('/api/v1/auth/register').send({ registrationToken: otherToken, ...REGISTRATION });

    expect(response.status).toBe(409);
  });

  it('requires the first name, the last name and a valid username', async () => {
    const registrationToken = await startRegistration();

    const missingName = await request(context.app).post('/api/v1/auth/register').send({ registrationToken, username: 'marie_cuisine' });
    const badUsername = await request(context.app).post('/api/v1/auth/register').send({ registrationToken, ...REGISTRATION, username: 'Marie Cuisine' });
    const badBirthDate = await request(context.app).post('/api/v1/auth/register').send({ registrationToken, ...REGISTRATION, birthDate: '2999-01-01' });

    expect([missingName.status, badUsername.status, badBirthDate.status]).toEqual([400, 400, 400]);
  });

  it('refuses an invalid registration token and an access token', async () => {
    const { token } = await context.createUser();

    const garbage = await request(context.app).post('/api/v1/auth/register').send({ registrationToken: 'nope', ...REGISTRATION });
    const access = await request(context.app).post('/api/v1/auth/register').send({ registrationToken: token, ...REGISTRATION });

    expect(garbage.status).toBe(401);
    expect(access.status).toBe(401);
  });
});

describe('username availability', () => {
  it('tells whether a username is free', async () => {
    await context.createUser({ username: 'taken_name' });

    const taken = await request(context.app).get('/api/v1/auth/username-availability').query({ username: 'taken_name' });
    const free = await request(context.app).get('/api/v1/auth/username-availability').query({ username: 'free_name' });
    const reserved = await request(context.app).get('/api/v1/auth/username-availability').query({ username: 'admin' });

    expect(taken.body).toEqual({ available: false });
    expect(free.body).toEqual({ available: true });
    expect(reserved.body).toEqual({ available: false });
  });

  it('refuses an invalid username', async () => {
    const response = await request(context.app).get('/api/v1/auth/username-availability').query({ username: 'No Good' });

    expect(response.status).toBe(400);
  });
});

describe('rate limit', () => {
  it('answers 429 after too many attempts from the same address', async () => {
    const limited = await createTestContext();
    const statuses: number[] = [];

    for (let attempt = 0; attempt < 31; attempt += 1) {
      const response = await request(limited.app).get('/api/v1/auth/username-availability').query({ username: 'free_name' });
      statuses.push(response.status);
    }
    await limited.close();

    expect(statuses.slice(0, 30).every((status) => status === 200)).toBe(true);
    expect(statuses[30]).toBe(429);
  });
});
