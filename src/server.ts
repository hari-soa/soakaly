import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { buildModules } from './container.js';
import { createPool } from './db/pool.js';

const config = loadConfig();
const pool = createPool(config);
const app = createApp({ config, modules: buildModules(config, pool) });

const server = app.listen(config.port, () => {
  console.log(`Soakaly API listening on port ${config.port}`);
});

const shutdown = (): void => {
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
