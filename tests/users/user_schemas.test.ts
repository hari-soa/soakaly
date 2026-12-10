import { describe, expect, it } from 'vitest';
import { BIRTH_DATE_SCHEMA, USERNAME_SCHEMA, isReservedUsername } from '../../src/modules/users/user_schemas.js';

describe('username schema', () => {
  it.each(['abc', 'marie_cuisine', 'chef.01', 'a'.repeat(20)])('accepts %s', (username) => {
    expect(USERNAME_SCHEMA.safeParse(username).success).toBe(true);
  });

  it.each(['ab', 'a'.repeat(21), 'Marie', 'with space', 'dash-ed', 'émile', ''])('refuses %s', (username) => {
    expect(USERNAME_SCHEMA.safeParse(username).success).toBe(false);
  });

  it('knows the reserved usernames', () => {
    expect(isReservedUsername('admin')).toBe(true);
    expect(isReservedUsername('marie')).toBe(false);
  });
});

describe('birth date schema', () => {
  it('accepts a valid past date', () => {
    expect(BIRTH_DATE_SCHEMA.safeParse('1990-05-17').success).toBe(true);
  });

  it.each(['1990-5-17', '2999-01-01', '1990-02-31', '1800-01-01', 'yesterday'])('refuses %s', (value) => {
    expect(BIRTH_DATE_SCHEMA.safeParse(value).success).toBe(false);
  });
});
