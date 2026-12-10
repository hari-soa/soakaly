import { z } from 'zod';

export const USERNAME_PATTERN = /^[a-z0-9_.]{3,20}$/;

const RESERVED_USERNAMES = new Set(['admin', 'administrator', 'api', 'me', 'root', 'soakaly', 'support', 'system']);
const EARLIEST_BIRTH_YEAR = 1900;

export const isReservedUsername = (username: string): boolean => RESERVED_USERNAMES.has(username);

const isValidPastDate = (value: string): boolean => {
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().startsWith(value) &&
    date.getTime() <= Date.now() &&
    date.getUTCFullYear() >= EARLIEST_BIRTH_YEAR
  );
};

export const USERNAME_SCHEMA = z
  .string()
  .regex(USERNAME_PATTERN, 'Username must have 3 to 20 lowercase letters, digits, dots or underscores');

export const FIRST_NAME_SCHEMA = z.string().trim().min(1).max(60);

export const LAST_NAME_SCHEMA = z.string().trim().min(1).max(60);

export const PROFILE_NAME_SCHEMA = z.string().trim().min(1).max(50);

export const BIRTH_DATE_SCHEMA = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Birth date must use the YYYY-MM-DD format')
  .refine(isValidPastDate, 'Birth date must be a valid date in the past');
