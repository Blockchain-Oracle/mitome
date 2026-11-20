// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import * as schema from './schema.js';

export * from './schema.js';

export const DEFAULT_DATABASE_URL = 'postgres://mitome:mitome@127.0.0.1:5433/mitome';

export function createDb(url: string, opts: { max?: number } = {}) {
  const pool = new Pool({ connectionString: url, max: opts.max ?? 10 });
  const db = drizzle({ client: pool, schema, casing: 'snake_case' });
  return { db, pool };
}
export type Db = ReturnType<typeof createDb>['db'];

/** Applies pending migrations (packages/db/drizzle). Only the API runs this. */
export async function migrateDatabase(db: Db) {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
}
