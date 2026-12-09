import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { runMigrations } from '../../src/db/migrate.js';

const buildFakePool = (applied: string[]) => {
  const client = { query: vi.fn().mockResolvedValue({ rows: [] }), release: vi.fn() };
  const pool = {
    query: vi.fn(async (text: string) => (text.startsWith('SELECT') ? { rows: applied.map((name) => ({ name })) } : { rows: [] })),
    connect: vi.fn().mockResolvedValue(client),
  };
  return { pool: pool as unknown as pg.Pool, client };
};

const buildDirectory = async (files: Record<string, string>): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), 'soakaly-migrations-'));
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(directory, name), content);
  }
  return directory;
};

describe('runMigrations', () => {
  it('applies pending migrations in order inside transactions', async () => {
    const directory = await buildDirectory({ '002_b.sql': 'SELECT 2;', '001_a.sql': 'SELECT 1;', 'notes.txt': 'ignored' });
    const { pool, client } = buildFakePool([]);

    const executed = await runMigrations(pool, directory);

    expect(executed).toEqual(['001_a.sql', '002_b.sql']);
    expect(client.query).toHaveBeenCalledWith('BEGIN');
    expect(client.query).toHaveBeenCalledWith('COMMIT');
    expect(client.release).toHaveBeenCalledTimes(2);
  });

  it('skips migrations that are already applied', async () => {
    const directory = await buildDirectory({ '001_a.sql': 'SELECT 1;', '002_b.sql': 'SELECT 2;' });
    const { pool } = buildFakePool(['001_a.sql']);

    expect(await runMigrations(pool, directory)).toEqual(['002_b.sql']);
  });

  it('rolls back and rethrows when a migration fails', async () => {
    const directory = await buildDirectory({ '001_a.sql': 'BROKEN;' });
    const { pool, client } = buildFakePool([]);
    client.query.mockImplementation(async (text: string) => {
      if (text === 'BROKEN;') {
        throw new Error('syntax error');
      }
      return { rows: [] };
    });

    await expect(runMigrations(pool, directory)).rejects.toThrow('syntax error');
    expect(client.query).toHaveBeenCalledWith('ROLLBACK');
    expect(client.release).toHaveBeenCalledTimes(1);
  });
});
