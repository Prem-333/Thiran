import { loadConfig } from './config.ts';
import { applySchema, openDatabase } from './db/database.ts';
import {
  DEMO_ORGANISER_EMAIL,
  DEMO_ORGANISER_PASSWORD,
  DEMO_VOLUNTEER_EMAIL,
  DEMO_VOLUNTEER_PASSWORD,
  seedDatabase,
} from './seedData.ts';

const config = loadConfig();
const db = openDatabase(config.dbPath);

try {
  applySchema(db);
  const result = seedDatabase(db);
  console.log(
    result.alreadySeeded
      ? `Database already seeded (${result.festId}) at ${config.dbPath}`
      : `Seeded ${result.festId} at ${config.dbPath}`
  );
  console.log(`Organiser login: ${DEMO_ORGANISER_EMAIL} / ${DEMO_ORGANISER_PASSWORD}`);
  console.log(`Volunteer login: ${DEMO_VOLUNTEER_EMAIL} / ${DEMO_VOLUNTEER_PASSWORD}`);
} finally {
  db.close();
}

