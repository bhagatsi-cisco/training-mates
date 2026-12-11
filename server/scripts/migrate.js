import { loadConfig } from '../src/core/config.js';
import { openDb } from '../src/core/db/index.js';

const db = openDb(loadConfig().databasePath);
console.log('Applied migrations:', db.prepare('SELECT version FROM schema_migrations ORDER BY version').pluck().all().join(', '));
db.close();
