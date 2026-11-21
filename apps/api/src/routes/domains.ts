// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// The workspace's verified domain (settings page).
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { requireWorkspace, type AppEnv } from '../lib/http.js';
import { domainOf, recordName, recordValue, removeDomain, setDomain, verifyDomain } from '../services/domains.js';

const view = (row: Awaited<ReturnType<typeof domainOf>>) =>
  row && {
    domain: row.domain,
    record: { type: 'TXT', name: recordName(row.domain), value: recordValue(row.token) },
    verifiedAt: row.verifiedAt,
    checkedAt: row.checkedAt,
  };

export const domainRoutes = new Hono<AppEnv>()
  .get('/workspace/domain', async (c) => {
    const { organizationId } = await requireWorkspace(c);
    return c.json({ domain: view(await domainOf(organizationId)) });
  })
  .put('/workspace/domain', zValidator('json', z.object({ domain: z.string().max(300) })), async (c) => {
    const { organizationId } = await requireWorkspace(c, 'admin');
    return c.json({ domain: view(await setDomain(organizationId, c.req.valid('json').domain)) });
  })
  .post('/workspace/domain/verify', async (c) => {
    const { organizationId } = await requireWorkspace(c, 'admin');
    return c.json({ domain: view(await verifyDomain(organizationId)) });
  })
  .delete('/workspace/domain', async (c) => {
    const { organizationId } = await requireWorkspace(c, 'admin');
    await removeDomain(organizationId);
    return c.json({ ok: true });
  });
