// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// The API owns migrations; the checker only reads forms and lists and keeps its sessions.
import { createDb } from '@mitome/db';
import { env } from './env.js';

export const { db, pool } = createDb(env.DATABASE_URL, { max: 5 });
