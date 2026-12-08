import { createServer } from 'node:http';
import { memoryDatabase } from './memory';
import { configuredDatabase, migrateDatabase } from './database';
import { createHandler } from './handler';

process.env.APP_ORIGIN ??= 'http://127.0.0.1:5173';
const db = process.env.DATABASE_URL ? await configuredDatabase() : await memoryDatabase();
if (!process.env.DATABASE_URL) await migrateDatabase(db);
const port = Number(process.env.LOCAL_API_PORT ?? 3001);
const server = createServer(createHandler(async () => db));
server.listen(port, '127.0.0.1', () => console.log(`Test API: http://127.0.0.1:${port}; database=${process.env.DATABASE_URL ? 'configured' : 'ephemeral PGlite'}`));
process.on('SIGINT', () => server.close(async () => { if ('close' in db && typeof db.close === 'function') await db.close(); process.exit(0); }));
