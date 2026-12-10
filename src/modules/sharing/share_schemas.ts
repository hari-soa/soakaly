import { z } from 'zod';
import { USERNAME_SCHEMA } from '../users/user_schemas.js';

const MAX_RECIPIENTS_PER_REQUEST = 20;

export const SHARE_WITH_USERS_SCHEMA = z.object({
  usernames: z
    .array(USERNAME_SCHEMA)
    .min(1)
    .max(MAX_RECIPIENTS_PER_REQUEST)
    .transform((usernames) => [...new Set(usernames)]),
});
