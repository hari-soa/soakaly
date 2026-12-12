import pg from 'pg';
import type { QueryResultRow } from 'pg';
import type { AppConfig } from '../config/env.js';

export interface Database {
  query<Row extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: Row[]; rowCount: number | null }>;
}

export const buildPoolSettings = (config: AppConfig): pg.PoolConfig => ({
  host: config.database.host,
  port: config.database.port,
  database: config.database.name,
  user: config.database.user,
  password: config.database.password,
  ssl: config.database.ssl ? { rejectUnauthorized: true } : false,
  max: 10,
  connectionTimeoutMillis: 10000,
});

export const createPool = (config: AppConfig): pg.Pool => new pg.Pool(buildPoolSettings(config));
