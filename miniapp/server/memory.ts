import { PGlite } from '@electric-sql/pglite';
import type { Database, Row } from './database.ts';

export async function memoryDatabase(): Promise<Database & { close: () => Promise<void> }> {
  const pg = new PGlite();
  await pg.waitReady;
  return {
    query: async (text, values = []) => (await pg.query(text, values)).rows as Row[],
    transaction: statements => pg.transaction(async tx => {
      const results: Row[][] = [];
      for (const statement of statements) results.push((await tx.query(statement.text, statement.values ?? [])).rows as Row[]);
      return results;
    }),
    close: () => pg.close(),
  };
}
