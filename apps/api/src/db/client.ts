// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { createDb, migrateDatabase as migrate } from '@mitome/db';
import { env } from '../env.js';

export const { db, pool } = createDb(env.DATABASE_URL);
export type { Db } from '@mitome/db';

/** Applies pending migrations at start. */
export const migrateDatabase = () => migrate(db);
