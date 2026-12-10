import { z } from 'zod';
import {
  BIRTH_DATE_SCHEMA,
  FIRST_NAME_SCHEMA,
  LAST_NAME_SCHEMA,
  PROFILE_NAME_SCHEMA,
  USERNAME_SCHEMA,
} from '../users/user_schemas.js';

export const UPDATE_ME_SCHEMA = z
  .object({
    username: USERNAME_SCHEMA,
    profileName: PROFILE_NAME_SCHEMA,
    firstName: FIRST_NAME_SCHEMA,
    lastName: LAST_NAME_SCHEMA,
    birthDate: BIRTH_DATE_SCHEMA.nullable(),
  })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, 'At least one field is required');

export type UpdateMeInput = z.infer<typeof UPDATE_ME_SCHEMA>;
