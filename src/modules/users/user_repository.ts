import type { Database } from '../../db/pool.js';
import type { IdentityProvider } from '../../shared/auth/auth_types.js';
import type { NewUser, UserChanges, UserRecord } from './user_types.js';

const USER_COLUMNS = `
  id,
  provider,
  provider_subject AS "providerSubject",
  username,
  profile_name AS "profileName",
  first_name AS "firstName",
  last_name AS "lastName",
  to_char(birth_date, 'YYYY-MM-DD') AS "birthDate",
  avatar_path AS "avatarPath",
  created_at AS "createdAt"
`;

const CHANGEABLE_COLUMNS: Record<keyof UserChanges, string> = {
  username: 'username',
  profileName: 'profile_name',
  firstName: 'first_name',
  lastName: 'last_name',
  birthDate: 'birth_date',
  avatarPath: 'avatar_path',
};

export interface UserRepository {
  findById: (id: string) => Promise<UserRecord | null>;
  findByUsername: (username: string) => Promise<UserRecord | null>;
  findByProvider: (provider: IdentityProvider, subject: string) => Promise<UserRecord | null>;
  findManyByUsernames: (usernames: string[]) => Promise<UserRecord[]>;
  exists: (id: string) => Promise<boolean>;
  isUsernameTaken: (username: string) => Promise<boolean>;
  create: (user: NewUser) => Promise<UserRecord>;
  update: (id: string, changes: UserChanges) => Promise<UserRecord | null>;
  remove: (id: string) => Promise<void>;
}

export const createUserRepository = (db: Database): UserRepository => {
  const findOne = async (condition: string, values: unknown[]) => {
    const result = await db.query<UserRecord>(`SELECT ${USER_COLUMNS} FROM users WHERE ${condition} LIMIT 1`, values);
    return result.rows[0] ?? null;
  };

  const findById = (id: string) => findOne('id = $1', [id]);

  const findByUsername = (username: string) => findOne('username = $1', [username]);

  const findByProvider = (provider: IdentityProvider, subject: string) =>
    findOne('provider = $1 AND provider_subject = $2', [provider, subject]);

  const findManyByUsernames = async (usernames: string[]) => {
    const result = await db.query<UserRecord>(`SELECT ${USER_COLUMNS} FROM users WHERE username = ANY($1::text[])`, [usernames]);
    return result.rows;
  };

  const exists = async (id: string) => {
    const result = await db.query('SELECT 1 FROM users WHERE id = $1', [id]);
    return result.rows.length > 0;
  };

  const isUsernameTaken = async (username: string) => {
    const result = await db.query('SELECT 1 FROM users WHERE username = $1', [username]);
    return result.rows.length > 0;
  };

  const create = async (user: NewUser) => {
    const result = await db.query<UserRecord>(
      `INSERT INTO users (provider, provider_subject, username, profile_name, first_name, last_name, birth_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING ${USER_COLUMNS}`,
      [user.provider, user.providerSubject, user.username, user.profileName, user.firstName, user.lastName, user.birthDate],
    );
    return result.rows[0] as UserRecord;
  };

  const update = async (id: string, changes: UserChanges) => {
    const entries = (Object.keys(CHANGEABLE_COLUMNS) as Array<keyof UserChanges>).filter((key) => key in changes);
    if (entries.length === 0) {
      return findById(id);
    }

    const assignments = entries.map((key, index) => `${CHANGEABLE_COLUMNS[key]} = $${index + 2}`);
    const values = entries.map((key) => changes[key] ?? null);
    const result = await db.query<UserRecord>(
      `UPDATE users SET ${assignments.join(', ')}, updated_at = now() WHERE id = $1 RETURNING ${USER_COLUMNS}`,
      [id, ...values],
    );
    return result.rows[0] ?? null;
  };

  const remove = async (id: string) => {
    await db.query('DELETE FROM users WHERE id = $1', [id]);
  };

  return { findById, findByUsername, findByProvider, findManyByUsernames, exists, isUsernameTaken, create, update, remove };
};
