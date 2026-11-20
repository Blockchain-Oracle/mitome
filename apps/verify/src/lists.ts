// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { and, eq } from 'drizzle-orm';
import { ownerList, ownerListEntry } from '@mitome/db';
import { listEntryHash } from '@mitome/crypto';
import { normalizeListEntry, type ListKind } from '@mitome/form-schema';
import { db } from './db.js';

/** Whether a verified value is on an owner's list (hashed exactly as the owner's browser hashed it). */
export async function onList(listId: string, kind: ListKind, value: string): Promise<boolean> {
  const normal = normalizeListEntry(kind, value);
  if (!normal) return false;
  const [list] = await db.select({ salt: ownerList.salt, kind: ownerList.kind }).from(ownerList).where(eq(ownerList.id, listId)).limit(1);
  if (!list || list.kind !== kind) return false;
  const [hit] = await db
    .select({ listId: ownerListEntry.listId })
    .from(ownerListEntry)
    .where(and(eq(ownerListEntry.listId, listId), eq(ownerListEntry.hash, listEntryHash(list.salt, normal))))
    .limit(1);
  return Boolean(hit);
}
