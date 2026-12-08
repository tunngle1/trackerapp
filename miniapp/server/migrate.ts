import { configuredDatabase, SCHEMA_VERSION } from './database.ts';

try {
  await configuredDatabase();
  console.log(`Database schema ready: version ${SCHEMA_VERSION}`);
} catch {
  console.error('Database migration failed. Check server environment variables and database availability; credentials are not printed.');
  process.exitCode = 1;
}
