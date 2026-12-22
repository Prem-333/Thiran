import { loadConfig } from './config.ts';
import { applySchema, openDatabase } from './db/database.ts';
import { createApp } from './app.ts';

const config = loadConfig();
const db = openDatabase(config.dbPath);
applySchema(db);

const app = createApp({
  db,
  sessionSecret: config.sessionSecret,
  uploadDir: config.uploadDir,
});

const server = app.listen(config.port, '127.0.0.1', () => {
  console.log(`FestPilot API running at http://127.0.0.1:${config.port}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

