import type pg from 'pg';
import type { ApiModule } from './app.js';
import type { AppConfig } from './config/env.js';

export const buildModules = (_config: AppConfig, _pool: pg.Pool): ApiModule[] => [];
