// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { env } from '../env.js';
import * as schema from './schema.js';

export const pool = new Pool({ connectionString: env.DATABASE_URL, max: 10 });
export const db = drizzle({ client: pool, schema, casing: 'snake_case' });
export type Db = typeof db;

/** Applies pending migrations (drizzle/), at start. */
export async function migrateDatabase() {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)) });
}
