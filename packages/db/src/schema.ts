// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Mitome's tables. The sign-in, workspace and teammate tables are Better
// Auth's (auth-schema.ts, generated); a workspace is an `organization`.
//
// What is stored, and what isn't: owners' keys only as ciphertext (vault);
// answers only as sealed boxes the server can't open; no respondent email,
// passport, account or wallet. A submission row knows its nullifier and
// answer key, which are public on chain anyway.
import { sql } from 'drizzle-orm';
import { customType, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, boolean } from 'drizzle-orm/pg-core';
import type { FormDocument } from '@mitome/form-schema';
import { organization, user } from './auth-schema.js';

export * from './auth-schema.js';

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => 'bytea',
  toDriver: (v) => Buffer.from(v),
  fromDriver: (v) => new Uint8Array(v),
});

const timestamps = {
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp({ withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
};

/** A Jubjub point as decimal strings (JSON can't hold bigints). */
export type PointJson = { x: string; y: string };

// --- Keys ------------------------------------------------------------------

/** A person's keys, sealed with their recovery key in their browser. */
export const vault = pgTable('vault', {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  sealed: bytea().notNull(),
  /** X25519 public key: answers to the workspace's forms are sealed to it. */
  boxPublicKey: bytea().notNull(),
  ...timestamps,
});

/**
 * A workspace's owner key: forms are deployed with its public half as
 * `ownerKey`, and any member can sign owner actions. The secret half is shared
 * only as sealed boxes, one per member, made in members' browsers.
 */
export const workspaceKey = pgTable('workspace_key', {
  organizationId: text()
    .primaryKey()
    .references(() => organization.id, { onDelete: 'cascade' }),
  signingPublicKey: jsonb().$type<PointJson>().notNull(),
  createdBy: text().references(() => user.id, { onDelete: 'set null' }),
  ...timestamps,
});

export const workspaceKeyShare = pgTable(
  'workspace_key_share',
  {
    organizationId: text()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    box: bytea().notNull(),
    sharedBy: text().references(() => user.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.userId] })],
);

// --- Forms -------------------------------------------------------------------

export const formStatus = pgEnum('form_status', ['draft', 'publishing', 'live', 'paused', 'closed']);

export const form = pgTable(
  'form',
  {
    id: text().primaryKey(),
    organizationId: text()
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    slug: text().notNull().unique(),
    title: text().notNull(),
    status: formStatus().default('draft').notNull(),
    /** The document being edited. */
    draft: jsonb().$type<FormDocument>().notNull(),
    /** Bumped on every save; a save names the revision it started from. */
    revision: integer().default(1).notNull(),
    publishedVersion: integer(),
    network: text(),
    contractAddress: text().unique(),
    rulesHash: text(),
    publishedAt: timestamp({ withTimezone: true }),
    createdBy: text().references(() => user.id, { onDelete: 'set null' }),
    archivedAt: timestamp({ withTimezone: true }),
    /** In the trash since then: hidden everywhere, restorable for 30 days, then purged. */
    deletedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [index().on(t.organizationId, t.updatedAt)],
);

/**
 * Browser push for one entry, set up from its receipt: reminders before the event (a day, then an hour) and word
 * when the draw is done. Tied to the receipt, never to a person; the browser's push service knows the device, not
 * the answer. Each message goes once.
 */
export const pushSubscription = pgTable(
  'push_subscription',
  {
    id: text().primaryKey(),
    submissionId: text()
      .notNull()
      .references(() => submission.id, { onDelete: 'cascade' }),
    /** One per browser; the same browser can have reminders on for several receipts. */
    endpoint: text().notNull(),
    p256dh: text().notNull(),
    auth: text().notNull(),
    remindedDay: boolean().default(false).notNull(),
    remindedHour: boolean().default(false).notNull(),
    toldDraw: boolean().default(false).notNull(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex().on(t.submissionId, t.endpoint), index().on(t.endpoint)],
);

/** Keys the server makes for itself once and keeps (the Web Push VAPID pair). */
export const serverKey = pgTable('server_key', {
  name: text().primaryKey(),
  value: jsonb().$type<Record<string, string>>().notNull(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
});

/** A person's own settings (a row only once they change one; no row means the defaults). */
export const userSetting = pgTable('user_setting', {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  /** A daily email with what happened on their forms, sent only on days something did (on by default). */
  digest: boolean().default(true).notNull(),
  /** When the last digest went out, so a restart never sends two in a day. */
  lastDigestAt: timestamp({ withTimezone: true }),
  ...timestamps,
});

/**
 * A form's earlier links: changing the slug keeps the old one working (posters and QR codes stay printed), so
 * public lookups fall back to these. A slug is either a form's or an alias, never both.
 */
export const formSlugAlias = pgTable('form_slug_alias', {
  slug: text().primaryKey(),
  formId: text()
    .notNull()
    .references(() => form.id, { onDelete: 'cascade' }),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
});

/** Saved snapshots: one per publish, plus manual restore points. */
export const formVersion = pgTable(
  'form_version',
  {
    id: text().primaryKey(),
    formId: text()
      .notNull()
      .references(() => form.id, { onDelete: 'cascade' }),
    version: integer().notNull(),
    document: jsonb().$type<FormDocument>().notNull(),
    createdBy: text().references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex().on(t.formId, t.version)],
);

export const publishStatus = pgEnum('publish_status', ['running', 'live', 'failed']);

/** One attempt to deploy a form's contract, with the steps the owner watches. */
export const publishJob = pgTable(
  'publish_job',
  {
    id: text().primaryKey(),
    formId: text()
      .notNull()
      .references(() => form.id, { onDelete: 'cascade' }),
    version: integer().notNull(),
    status: publishStatus().default('running').notNull(),
    step: text().notNull(),
    error: text(),
    contractAddress: text(),
    txId: text(),
    startedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index().on(t.formId, t.startedAt)],
);

export const ownerActionStatus = pgEnum('owner_action_status', ['running', 'done', 'failed']);

/** An owner-signed change relayed to the chain (pause, close, add or remove an answer key). */
export const ownerAction = pgTable('owner_action', {
  id: text().primaryKey(),
  formId: text()
    .notNull()
    .references(() => form.id, { onDelete: 'cascade' }),
  action: text().notNull(),
  value: text().notNull(),
  nonce: text().notNull(),
  status: ownerActionStatus().default('running').notNull(),
  txId: text(),
  error: text(),
  requestedBy: text().references(() => user.id, { onDelete: 'set null' }),
  ...timestamps,
});

// --- Answers -------------------------------------------------------------

/**
 * sponsoring: received, being paid for and sent
 * submitted:  sent to the node, waiting for a block
 * recorded:   on chain, and the chain's receipt matches this row
 * rebuild:    the proof went stale (another answer changed the map); the
 *             person's browser rebuilds it and sends it again
 * rejected:   refused (already answered, closed, bad proof, receipt mismatch)
 */
export const submissionStatus = pgEnum('submission_status', ['sponsoring', 'submitted', 'recorded', 'rebuild', 'rejected']);

export const submission = pgTable(
  'submission',
  {
    /** Also the public receipt id (/r/<id>). */
    id: text().primaryKey(),
    formId: text()
      .notNull()
      .references(() => form.id, { onDelete: 'cascade' }),
    circuit: text().notNull(),
    /** Hex. Public on chain once recorded. */
    nullifier: text().notNull(),
    /** Hex Ed25519 key that signed the box; the chain records it under the nullifier. */
    answerKey: text().notNull(),
    /** The sealed answer; null after the person deletes it. */
    box: bytea(),
    signature: bytea().notNull(),
    status: submissionStatus().default('sponsoring').notNull(),
    txId: text(),
    attempts: integer().default(1).notNull(),
    error: text(),
    recordedAt: timestamp({ withTimezone: true }),
    deletedAt: timestamp({ withTimezone: true }),
    /** Owner-side flags in the responses table. */
    starred: boolean().default(false).notNull(),
    archived: boolean().default(false).notNull(),
    ...timestamps,
  },
  (t) => [
    index().on(t.formId, t.createdAt),
    // One live answer per person per form (the chain enforces it for recorded
    // ones); a refused answer frees the nullifier for another try.
    uniqueIndex('submission_live_nullifier').on(t.formId, t.nullifier).where(sql`${t.status} <> 'rejected'`),
  ],
);

/**
 * A file answer, sealed in the person's browser to the form's answer keys and
 * bound to that answer's key. The bytes live in file storage (lib/files.ts);
 * files never attached to an answer are removed after a day.
 */
export const answerFile = pgTable(
  'answer_file',
  {
    id: text().primaryKey(),
    formId: text()
      .notNull()
      .references(() => form.id, { onDelete: 'cascade' }),
    submissionId: text().references(() => submission.id, { onDelete: 'cascade' }),
    size: integer().notNull(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index().on(t.submissionId), index().on(t.createdAt)],
);

// --- Fair draw ------------------------------------------------------------

/**
 * A form's fair draw (packages/contract SPEC.md, "Fair draw"). The draw service
 * finds the dice-roll block after the closing time and computes the winners by
 * the public rules; the owner's browser then seals the fingerprint on chain
 * (`recordDraw`). Everything here is public, and anyone can recompute it.
 */
export const formDraw = pgTable('form_draw', {
  formId: text()
    .primaryKey()
    .references(() => form.id, { onDelete: 'cascade' }),
  winnerCount: integer().notNull(),
  /** The dice-roll block: the first at or after closesAt + 60 s. */
  blockHeight: integer().notNull(),
  /** Hex. */
  blockHash: text().notNull(),
  blockTime: timestamp({ withTimezone: true }).notNull(),
  /** Receipts on chain when drawn. */
  entries: integer().notNull(),
  /** Winning nullifiers (decimal, as in `submission.nullifier`), lowest ticket first. */
  winners: jsonb().$type<string[]>().notNull(),
  /** Decimal field element `recordDraw` stores: keyField(drawDigest(...)). */
  fingerprint: text().notNull(),
  recordedTxId: text(),
  recordedAt: timestamp({ withTimezone: true }),
  ...timestamps,
});

/**
 * A winner's claim: a short note sealed in their browser to the form's answer
 * keys ("send the ticket to ..."), signed with the winning entry's one-time
 * answer key, so the owner knows it comes from the winner and learns nothing
 * about anyone else.
 */
export const claim = pgTable(
  'claim',
  {
    id: text().primaryKey(),
    formId: text()
      .notNull()
      .references(() => form.id, { onDelete: 'cascade' }),
    submissionId: text()
      .notNull()
      .references(() => submission.id, { onDelete: 'cascade' }),
    box: bytea().notNull(),
    signature: bytea().notNull(),
    /** When the team marked it dealt with (the claims inbox). */
    handledAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex('claim_submission').on(t.submissionId), index().on(t.formId, t.createdAt)],
);

/**
 * Updates from a form's team to everyone who entered, shown on the entries page
 * and every receipt. Signed in the team's browser with the workspace owner key,
 * whose public half is sealed in the form's contract, so anyone can check one
 * came from the team (signing.ts `announcementIsValid`).
 */
export const announcement = pgTable(
  'announcement',
  {
    id: text().primaryKey(),
    formId: text()
      .notNull()
      .references(() => form.id, { onDelete: 'cascade' }),
    body: text().notNull(),
    /** Part of what was signed, so it can't be re-dated. */
    postedAt: timestamp({ withTimezone: true }).notNull(),
    /** The Jubjub Schnorr signature, as JSON (decimal strings). */
    signature: jsonb().$type<{ announcement: { x: string; y: string }; response: string }>().notNull(),
    createdBy: text().references(() => user.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [index().on(t.formId, t.postedAt)],
);

// --- Tickets and check-in --------------------------------------------------

/**
 * A door link: lets someone without a Mitome account (a volunteer at the door)
 * check tickets in for one form, until it's revoked. Only its hash is stored;
 * the token itself is shown once, as a link and a QR.
 */
export const doorLink = pgTable(
  'door_link',
  {
    id: text().primaryKey(),
    formId: text()
      .notNull()
      .references(() => form.id, { onDelete: 'cascade' }),
    /** SHA-256 of the token, hex. */
    tokenHash: text().notNull(),
    label: text().notNull(),
    createdBy: text().references(() => user.id, { onDelete: 'set null' }),
    revokedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex('door_link_token').on(t.tokenHash), index().on(t.formId)],
);

/**
 * A ticket used at the door. Keyed by the entry's nullifier (public on chain),
 * so it says which entry came in and when, never who they are. One per entry.
 */
export const checkIn = pgTable(
  'check_in',
  {
    formId: text()
      .notNull()
      .references(() => form.id, { onDelete: 'cascade' }),
    /** Decimal, as in `submission.nullifier`. */
    nullifier: text().notNull(),
    checkedInAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    /** Guests who came in on this ticket besides its holder (up to the form's `settings.guests`). */
    guests: integer().default(0).notNull(),
    /** Checked in from the team's guest list without scanning (a dead phone), by a teammate. */
    manual: boolean().default(false).notNull(),
    /** Who scanned it: a teammate, or a door link. */
    byUser: text().references(() => user.id, { onDelete: 'set null' }),
    byDoorLink: text().references(() => doorLink.id, { onDelete: 'set null' }),
  },
  (t) => [primaryKey({ columns: [t.formId, t.nullifier] }), index().on(t.formId, t.checkedInAt)],
);

// --- Owner lists (emails, accounts, wallets a form accepts) ------------------

export const listKind = pgEnum('list_kind', ['email', 'account', 'wallet']);

/**
 * A list an owner uploads ("people on my waitlist", "our Discord members").
 * The owner's browser hashes every entry with the list's salt before upload,
 * so Mitome never receives the list itself. Accepted leak: someone holding the
 * database could test guesses against a list's salt.
 */
export const ownerList = pgTable('owner_list', {
  id: text().primaryKey(),
  organizationId: text()
    .notNull()
    .references(() => organization.id, { onDelete: 'cascade' }),
  kind: listKind().notNull(),
  name: text().notNull(),
  salt: bytea().notNull(),
  entries: integer().default(0).notNull(),
  createdBy: text().references(() => user.id, { onDelete: 'set null' }),
  ...timestamps,
});

export const ownerListEntry = pgTable(
  'owner_list_entry',
  {
    listId: text()
      .notNull()
      .references(() => ownerList.id, { onDelete: 'cascade' }),
    /** HMAC-SHA256(list salt, normalised entry). */
    hash: bytea().notNull(),
  },
  (t) => [primaryKey({ columns: [t.listId, t.hash] })],
);

// --- Checker -----------------------------------------------------------------

/**
 * One person working through a form's checks. It belongs to the person's
 * subject key (the hash of their secret for this form) and records which
 * checks passed, not who passed them. The nullifier seed derived from the
 * verified identity is kept until the pass is issued. Gone after an hour.
 */
export const verificationSession = pgTable(
  'verification_session',
  {
    id: text().primaryKey(),
    formId: text()
      .notNull()
      .references(() => form.id, { onDelete: 'cascade' }),
    /** pureCircuits.subjectKey(secret), as decimal. */
    subject: text().notNull(),
    /** Check kinds that passed. */
    passed: jsonb().$type<string[]>().default([]).notNull(),
    /** Nullifier seed candidates by identity kind (see apps/verify seeds.ts), hex. */
    seeds: jsonb().$type<Record<string, string>>().default({}).notNull(),
    /** Short-lived values a step needs (OAuth state, email code hash, wallet nonce). */
    pending: jsonb().$type<Record<string, unknown>>().default({}).notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index().on(t.expiresAt)],
);

// --- Webhooks -------------------------------------------------------------

export const webhook = pgTable('webhook', {
  id: text().primaryKey(),
  organizationId: text()
    .notNull()
    .references(() => organization.id, { onDelete: 'cascade' }),
  /** Null: every form in the workspace. */
  formId: text().references(() => form.id, { onDelete: 'cascade' }),
  url: text().notNull(),
  /** Standard Webhooks secret ("whsec_" + base64). */
  secret: text().notNull(),
  enabled: boolean().default(true).notNull(),
  createdBy: text().references(() => user.id, { onDelete: 'set null' }),
  ...timestamps,
});

export const deliveryStatus = pgEnum('delivery_status', ['pending', 'delivered', 'failed']);

export const webhookDelivery = pgTable(
  'webhook_delivery',
  {
    id: text().primaryKey(),
    webhookId: text()
      .notNull()
      .references(() => webhook.id, { onDelete: 'cascade' }),
    submissionId: text()
      .notNull()
      .references(() => submission.id, { onDelete: 'cascade' }),
    event: text().notNull(),
    status: deliveryStatus().default('pending').notNull(),
    attempts: integer().default(0).notNull(),
    responseStatus: integer(),
    lastError: text(),
    nextAttemptAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    ...timestamps,
  },
  (t) => [index().on(t.status, t.nextAttemptAt)],
);

// --- Verified domains ------------------------------------------------------------

/**
 * A workspace proves it controls a domain with a DNS TXT record at
 * `_mitome.<domain>`; its forms then show "Published by <domain>". The record
 * is checked again from time to time, and the badge goes when the record does.
 */
export const verifiedDomain = pgTable('verified_domain', {
  organizationId: text()
    .primaryKey()
    .references(() => organization.id, { onDelete: 'cascade' }),
  domain: text().notNull(),
  /** Random; the TXT record must read `mitome-verify=<token>`. */
  token: text().notNull(),
  verifiedAt: timestamp({ withTimezone: true }),
  checkedAt: timestamp({ withTimezone: true }),
  ...timestamps,
});
