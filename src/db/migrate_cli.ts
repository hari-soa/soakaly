import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config/env.js';
import { createPool } from './pool.js';
import { runMigrations } from './migrate.js';

const MIGRATIONS_DIRECTORY = fileURLToPath(new URL('../../migrations', import.meta.url));

const main = async (): Promise<void> => {
  const pool = createPool(loadConfig());

  try {
    const executed = await runMigrations(pool, MIGRATIONS_DIRECTORY);
    console.log(executed.length === 0 ? 'Database is up to date' : `Applied: ${executed.join(', ')}`);
  } finally {
    await pool.end();
  }
};

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
