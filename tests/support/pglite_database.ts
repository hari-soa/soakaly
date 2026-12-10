import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import type { QueryResultRow } from 'pg';
import type { Database } from '../../src/db/pool.js';

const MIGRATIONS_DIRECTORY = fileURLToPath(new URL('../../migrations', import.meta.url));

export interface TestDatabase extends Database {
  close: () => Promise<void>;
}

export const createTestDatabase = async (): Promise<TestDatabase> => {
  const engine = new PGlite();
  const files = readdirSync(MIGRATIONS_DIRECTORY)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  for (const file of files) {
    await engine.exec(readFileSync(join(MIGRATIONS_DIRECTORY, file), 'utf8'));
  }

  return {
    query: async <Row extends QueryResultRow = QueryResultRow>(text: string, values: unknown[] = []) => {
      const result = await engine.query<Row>(text, values);
      return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
    },
    close: () => engine.close(),
  };
};
