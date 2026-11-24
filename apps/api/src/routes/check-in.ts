// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The door: checking tickets in. Teammates use their session; volunteers use a
// door link (/api/public/door/<token>), which works for one form only and can be
// turned off. Neither learns who anyone is: a ticket names an entry, not a person.
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { decodeTicketCode } from '@mitome/crypto';
import { db } from '../db/client.js';
import { form } from '../db/schema.js';
import { fieldText } from '../lib/encoding.js';
import { fail, requireWorkspace, type AppEnv } from '../lib/http.js';
import { allow } from '../lib/rate-limit.js';
import { checkInEntry, checkInTicket, createDoorLink, deleteDoorLink, doorLinkFor, doorState, listDoorLinks, revokeDoorLink, setGuests, undoCheckIn } from '../services/tickets.js';
import { clientIp } from './public.js';

/** Scans per door link (or teammate) per minute: a busy door does one every few seconds. */
const SCANS_PER_MINUTE = 120;

const codeBody = z.object({ code: z.string().min(1).max(400) });
const guestsBody = z.object({ guests: z.number().int().min(0).max(9) });
const nullifierParam = z.object({ id: z.string(), nullifier: fieldText });

function parseCode(text: string) {
  // Accept the whole QR link (…/t/<slug>#<code>) or just the code.
  const code = decodeTicketCode(text.includes('#') ? text.slice(text.indexOf('#') + 1) : text);
  return code ?? fail(422, 'That isn’t a Mitome ticket');
}

async function ownForm(formId: string, organizationId: string) {
  const [row] = await db.select({ id: form.id }).from(form).where(and(eq(form.id, formId), eq(form.organizationId, organizationId))).limit(1);
  return row ?? fail(404, 'No such form');
}

export const checkInRoutes = new Hono<AppEnv>()
  .get('/forms/:id/door', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const f = await ownForm(c.req.param('id'), organizationId);
    return c.json({ ...(await doorState(f.id)), doorLinks: await listDoorLinks(f.id) });
  })
  .post('/forms/:id/check-ins', zValidator('json', codeBody), async (c) => {
    const { user, organizationId } = await requireWorkspace(c);
    const f = await ownForm(c.req.param('id'), organizationId);
    if (!allow(`scan:${user.id}`, SCANS_PER_MINUTE, 60_000)) fail(429, 'Too many scans at once. Wait a moment.');
    return c.json(await checkInTicket(f.id, parseCode(c.req.valid('json').code), { userId: user.id }));
  })
  // Their phone died: a teammate finds them by name in the guest list (answers only the team can open).
  .post('/forms/:id/check-ins/:nullifier', zValidator('param', nullifierParam), async (c) => {
    const { user, organizationId } = await requireWorkspace(c);
    const f = await ownForm(c.req.param('id'), organizationId);
    return c.json(await checkInEntry(f.id, c.req.valid('param').nullifier, user.id));
  })
  .patch('/forms/:id/check-ins/:nullifier', zValidator('param', nullifierParam), zValidator('json', guestsBody), async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const f = await ownForm(c.req.param('id'), organizationId);
    return c.json(await setGuests(f.id, c.req.valid('param').nullifier, c.req.valid('json').guests));
  })
  .delete('/forms/:id/check-ins/:nullifier', zValidator('param', z.object({ id: z.string(), nullifier: fieldText })), async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const f = await ownForm(c.req.param('id'), organizationId);
    await undoCheckIn(f.id, c.req.valid('param').nullifier);
    return c.body(null, 204);
  })
  .post('/forms/:id/door-links', zValidator('json', z.object({ label: z.string().trim().min(1).max(60) })), async (c) => {
    const { user, organizationId } = await requireWorkspace(c);
    const f = await ownForm(c.req.param('id'), organizationId);
    return c.json(await createDoorLink(f.id, c.req.valid('json').label, user.id), 201);
  })
  .patch('/forms/:id/door-links/:linkId', zValidator('json', z.object({ revoked: z.literal(true) })), async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const f = await ownForm(c.req.param('id'), organizationId);
    await revokeDoorLink(f.id, c.req.param('linkId'));
    return c.json({ ok: true });
  })
  .delete('/forms/:id/door-links/:linkId', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    const f = await ownForm(c.req.param('id'), organizationId);
    await deleteDoorLink(f.id, c.req.param('linkId'));
    return c.body(null, 204);
  })
  // Volunteers at the door: the token is the only credential, and it names one form.
  .get('/public/door/:token', async (c) => {
    const link = await doorLinkFor(c.req.param('token'));
    c.header('cache-control', 'no-store');
    return c.json({ ...(await doorState(link.formId)), label: link.label });
  })
  .post('/public/door/:token/check-ins', zValidator('json', codeBody), async (c) => {
    const link = await doorLinkFor(c.req.param('token'));
    if (!allow(`scan:${link.id}:${clientIp(c)}`, SCANS_PER_MINUTE, 60_000)) fail(429, 'Too many scans at once. Wait a moment.');
    return c.json(await checkInTicket(link.formId, parseCode(c.req.valid('json').code), { doorLinkId: link.id }));
  })
  .patch('/public/door/:token/check-ins/:nullifier', zValidator('param', z.object({ token: z.string(), nullifier: fieldText })), zValidator('json', guestsBody), async (c) => {
    const link = await doorLinkFor(c.req.param('token'));
    return c.json(await setGuests(link.formId, c.req.valid('param').nullifier, c.req.valid('json').guests));
  })
  .delete('/public/door/:token/check-ins/:nullifier', zValidator('param', z.object({ token: z.string(), nullifier: fieldText })), async (c) => {
    const link = await doorLinkFor(c.req.param('token'));
    await undoCheckIn(link.formId, c.req.valid('param').nullifier);
    return c.body(null, 204);
  });
