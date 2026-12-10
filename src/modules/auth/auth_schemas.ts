import { z } from 'zod';
import {
  BIRTH_DATE_SCHEMA,
  FIRST_NAME_SCHEMA,
  LAST_NAME_SCHEMA,
  PROFILE_NAME_SCHEMA,
  USERNAME_SCHEMA,
} from '../users/user_schemas.js';

export const GOOGLE_SIGN_IN_SCHEMA = z.object({
  idToken: z.string().min(1),
});

export const APPLE_SIGN_IN_SCHEMA = z.object({
  idToken: z.string().min(1),
  firstName: z.string().trim().max(60).optional(),
  lastName: z.string().trim().max(60).optional(),
});

export const REGISTER_SCHEMA = z.object({
  registrationToken: z.string().min(1),
  username: USERNAME_SCHEMA,
  profileName: PROFILE_NAME_SCHEMA.optional(),
  firstName: FIRST_NAME_SCHEMA,
  lastName: LAST_NAME_SCHEMA,
  birthDate: BIRTH_DATE_SCHEMA.nullable().optional(),
});

export const USERNAME_AVAILABILITY_QUERY_SCHEMA = z.object({
  username: USERNAME_SCHEMA,
});

export type RegisterInput = z.infer<typeof REGISTER_SCHEMA>;
