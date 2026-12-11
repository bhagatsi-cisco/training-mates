import { loadConfig } from './core/config.js';
import { openDb } from './core/db/index.js';
import { buildApp } from './app.js';

const config = loadConfig();
const db = openDb(config.databasePath);
const app = await buildApp({ db, config });

const shutdown = async (signal) => {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  db.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

try {
  await app.listen({ port: config.port, host: config.host });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
