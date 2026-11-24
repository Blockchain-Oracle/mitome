// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Mitome's MCP server: what an AI agent (Claude, ChatGPT, Cursor, Claude Code)
// can do in the workspace its owner approved. It builds, edits, checks and
// publishes forms and reads counts. It never reads answers: they're sealed to
// keys that live only in the team's browsers, and nothing here serves them.
// Steps that need the owner's signing key (pause, close, a draw's seal) come
// back as links into Mitome.
//
// One server per request (createMcpHandler's factory), closed over the
// principal from the access token, so nothing is shared between callers.
import { and, count, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/server';
import { RESOURCE_MIME_TYPE, registerAppResource, registerAppTool } from '@modelcontextprotocol/ext-apps/server';
import { BlockSchema, EndingSchema, FORM_DOCUMENT_VERSION, FormDocumentSchema, SettingsSchema, ThemeSchema, WelcomeSchema, emptyForm, fromWallClock, isKnownZone, type Block, type FormDocument } from '@mitome/form-schema';
import { db } from '../db/client.js';
import { checkIn, form, organization, submission, user, vault, workspaceKey } from '../db/schema.js';
import { env, networks, type Network } from '../env.js';
import { newId, newSlug } from '../lib/ids.js';
import { latestPublishJob, publishForm } from '../services/publish.js';
import { publicDraw } from '../services/draws.js';
import { publishedForm } from '../services/answers.js';

const APP = env.APP_ORIGINS[0]!;
export const PREVIEW_URI = 'ui://mitome/form-preview.html';

export interface Principal {
  userId: string;
  organizationId: string;
  scopes: ReadonlySet<string>;
}

// --- Small helpers -------------------------------------------------------------------

type ToolResult = { content: { type: 'text'; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean };
const ok = (text: string, data?: Record<string, unknown>): ToolResult => ({ content: [{ type: 'text', text }], ...(data ? { structuredContent: data } : {}) });
const refuse = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true });

/** Runs a tool body, turning Mitome's HTTP errors (fail()) into tool errors the agent can read and act on. */
async function run(body: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await body();
  } catch (err) {
    return refuse(err instanceof Error ? err.message : 'Something went wrong on Mitome’s side');
  }
}

/** A schema's fields, all optional and without defaults: a patch only changes what it names. */
function patchOf<T extends z.ZodObject>(schema: T) {
  const shape = Object.fromEntries(
    Object.entries(schema.shape).map(([key, field]) => {
      let inner = field as z.ZodType;
      while (inner instanceof z.ZodDefault || inner instanceof z.ZodOptional) inner = (inner as z.ZodDefault | z.ZodOptional).unwrap() as z.ZodType;
      return [key, inner.optional()];
    }),
  );
  return z.object(shape);
}

const links = (f: { id: string; slug: string; contractAddress: string | null }) => ({
  appOrigin: APP,
  editorUrl: `${APP}/forms/${f.id}`,
  publicUrl: f.contractAddress ? `${APP}/f/${f.slug}` : null,
  entriesUrl: f.contractAddress ? `${APP}/f/${f.slug}/entries` : null,
});

/** What would stop this draft from publishing, in the editor's own words. */
function problemsOf(doc: unknown): string[] {
  const problems: string[] = [];
  const parsed = FormDocumentSchema.safeParse(doc);
  if (!parsed.success) for (const issue of parsed.error.issues.slice(0, 10)) problems.push(`${issue.path.join('.') || 'form'}: ${issue.message}`);
  const d = (parsed.success ? parsed.data : doc) as Partial<FormDocument>;
  if (Array.isArray(d.blocks) && d.blocks.length === 0) problems.push('Add at least one question');
  for (const b of d.blocks ?? [])
    if (b.type === 'verification' && b.check.kind === 'email' && b.check.mode === 'domain' && b.check.domains?.some((x) => x === 'yourcompany.com' || x === 'example.com'))
      problems.push(`${b.title}: replace the sample email domain with the team’s own`);
  if (d.settings?.event && !d.settings.event.place?.trim()) problems.push('The event needs a place (a venue, or “Online”)');
  return problems;
}

// --- Data access, always inside the approved workspace ------------------------------

async function ownForm(p: Principal, formId: string) {
  const [row] = await db
    .select()
    .from(form)
    .where(and(eq(form.id, formId), eq(form.organizationId, p.organizationId), isNull(form.deletedAt)))
    .limit(1);
  if (!row) throw new Error(`No form ${formId} in this workspace. Use list_forms to see its forms.`);
  return row;
}

/** Saves a new draft if nobody else saved since `revision` (the editor's own compare-and-save). */
async function saveDraft(p: Principal, formId: string, revision: number, draft: FormDocument) {
  const [updated] = await db
    .update(form)
    .set({ draft, title: draft.title || 'Untitled form', revision: (await ownForm(p, formId)).revision + 1 })
    .where(and(eq(form.id, formId), eq(form.organizationId, p.organizationId), eq(form.revision, revision)))
    .returning({ revision: form.revision });
  if (!updated) throw new Error('This form changed since you read it (someone may be editing it in Mitome). Read it again with get_form and redo the change.');
  return updated.revision;
}

async function keysReady(p: Principal) {
  const [[v], [k]] = await Promise.all([
    db.select({ id: vault.userId }).from(vault).where(eq(vault.userId, p.userId)).limit(1),
    db.select({ id: workspaceKey.organizationId }).from(workspaceKey).where(eq(workspaceKey.organizationId, p.organizationId)).limit(1),
  ]);
  return Boolean(v && k);
}

// --- Edits ---------------------------------------------------------------------------

// Agents write times the way people say them ("2026-12-12T19:00" in the event's zone): working out Unix
// seconds by hand is where models slip by a day or a zone. Unix seconds still work.
const Time = z.union([
  z.number().int().positive(),
  z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/, 'Use "2026-12-12T19:00", or Unix seconds'),
]);
const EventInput = SettingsSchema.shape.event.unwrap().extend({ startsAt: Time, endsAt: Time.optional() });
const SettingsPatch = patchOf(SettingsSchema).extend({ opensAt: Time.optional(), closesAt: Time.optional(), event: EventInput.optional() });
// patchOf() builds its shape dynamically, so the parsed input is typed here.
type SettingsInput = Record<string, unknown> & { opensAt?: z.infer<typeof Time>; closesAt?: z.infer<typeof Time>; event?: z.infer<typeof EventInput> };

/** Turns clock times into Unix seconds: read in the event's zone (the one given, else the form's), or UTC. */
function resolveTimes(input: SettingsInput, current: FormDocument['settings']): Partial<FormDocument['settings']> {
  const zone = input.event?.timeZone ?? current.event?.timeZone ?? 'UTC';
  if (!isKnownZone(zone)) throw new Error(`Unknown time zone "${zone}". Use an IANA name like Africa/Lagos or America/New_York.`);
  const unix = (t: number | string | undefined, field: string) => {
    if (t === undefined || typeof t === 'number') return t;
    const at = /T[\d:.]+(Z|[+-]\d{2}:?\d{2})$/.test(t) ? Math.floor(Date.parse(t) / 1000) : fromWallClock(t, zone);
    if (at === undefined || Number.isNaN(at)) throw new Error(`${field} isn’t a date and time I can read: "${t}"`);
    return at;
  };
  const { event, opensAt, closesAt, ...rest } = input;
  return {
    ...(rest as Partial<FormDocument['settings']>),
    ...(opensAt !== undefined && { opensAt: unix(opensAt, 'opensAt') }),
    ...(closesAt !== undefined && { closesAt: unix(closesAt, 'closesAt') }),
    ...(event && { event: { ...event, timeZone: event.timeZone ?? current.event?.timeZone, startsAt: unix(event.startsAt, 'event.startsAt')!, endsAt: unix(event.endsAt, 'event.endsAt') } }),
  };
}

const SETTINGS_HELP =
  'Write times as the clock reads where the event is, like "2026-12-12T19:00", and give event.timeZone as the organiser’s IANA zone (e.g. Africa/Lagos): times are read in it and shown labelled with it. With no event, times are UTC unless they carry an offset ("…T19:00+01:00"). draw: winners picked by Midnight after closesAt. responseLimit: first come. event + tickets: a ticket per spot, scanned at the door; guests: plus-ones each ticket may bring (0–9). contact: how people reach the organiser.';
const ThemePatch = patchOf(ThemeSchema);
const WelcomePatch = patchOf(WelcomeSchema);
const CLEARABLE = ['opensAt', 'closesAt', 'responseLimit', 'draw', 'event'] as const;

const Change = z.discriminatedUnion('op', [
  z.object({ op: z.literal('set_title'), title: z.string().trim().min(1).max(120) }),
  z.object({
    op: z.literal('add_block'),
    block: BlockSchema.describe('A question, a statement, or a verification check. Give it a short unique id (letters, digits, _ or -).'),
    after: z.string().optional().describe('Id of the block to put it after. Leave out to add it at the end.'),
  }),
  z.object({ op: z.literal('update_block'), blockId: z.string(), block: BlockSchema.describe('The whole block as it should be now; keep its id.') }),
  z.object({ op: z.literal('remove_block'), blockId: z.string() }),
  z.object({ op: z.literal('move_block'), blockId: z.string(), toIndex: z.number().int().min(0) }),
  z.object({ op: z.literal('set_welcome'), welcome: WelcomePatch.describe('The welcome screen; only the fields given change.') }),
  z.object({ op: z.literal('set_endings'), endings: z.array(EndingSchema).min(1).max(5) }),
  z.object({
    op: z.literal('set_settings'),
    settings: SettingsPatch.describe(SETTINGS_HELP),
    clear: z.array(z.enum(CLEARABLE)).optional().describe('Settings to remove.'),
  }),
  z.object({ op: z.literal('set_theme'), theme: ThemePatch.describe('Colours as #rrggbb. coverImageUrl: one of /covers/<name>.svg or an https image.') }),
]);
type Change = z.infer<typeof Change>;

function applyChange(doc: FormDocument, c: Change): FormDocument {
  const blocks = [...doc.blocks];
  const at = (id: string) => {
    const i = blocks.findIndex((b) => b.id === id);
    if (i < 0) throw new Error(`No block ${id} in this form`);
    return i;
  };
  const freshId = (b: Block): Block => (blocks.some((x) => x.id === b.id) ? { ...b, id: `${b.id.slice(0, 30)}_${Math.random().toString(36).slice(2, 8)}` } : b);
  switch (c.op) {
    case 'set_title':
      return { ...doc, title: c.title, welcome: doc.welcome && doc.welcome.title === doc.title ? { ...doc.welcome, title: c.title } : doc.welcome };
    case 'add_block': {
      const b = freshId(c.block);
      blocks.splice(c.after ? at(c.after) + 1 : blocks.length, 0, b);
      return { ...doc, blocks };
    }
    case 'update_block':
      blocks[at(c.blockId)] = { ...c.block, id: c.blockId } as Block;
      return { ...doc, blocks };
    case 'remove_block':
      blocks.splice(at(c.blockId), 1);
      return { ...doc, blocks, logic: doc.logic.filter((r) => r.from !== c.blockId && !r.actions.some((a) => a.type === 'jump' && a.to === c.blockId)) };
    case 'move_block': {
      const [b] = blocks.splice(at(c.blockId), 1);
      blocks.splice(Math.min(c.toIndex, blocks.length), 0, b!);
      return { ...doc, blocks };
    }
    case 'set_welcome':
      return { ...doc, welcome: { enabled: true, title: doc.title, buttonLabel: 'Start', ...doc.welcome, ...stripUndefined(c.welcome) } as FormDocument['welcome'] };
    case 'set_endings':
      return { ...doc, endings: c.endings };
    case 'set_settings': {
      const settings = { ...doc.settings, ...stripUndefined(resolveTimes(c.settings as SettingsInput, doc.settings)) } as Record<string, unknown>;
      for (const k of c.clear ?? []) delete settings[k];
      return { ...doc, settings: settings as FormDocument['settings'] };
    }
    case 'set_theme':
      return { ...doc, theme: { ...doc.theme, ...stripUndefined(c.theme) } as FormDocument['theme'] };
  }
}

const stripUndefined = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

// --- The server ----------------------------------------------------------------------

const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

/** The in-chat preview (MCP Apps), built by apps/web (`npm run build:mcp-preview`) and served from the app. */
let previewCache: { html: string; at: number } | undefined;
async function previewHtml() {
  if (previewCache && Date.now() - previewCache.at < 10 * 60_000) return previewCache.html;
  const res = await fetch(`${env.MCP_PREVIEW_ORIGIN ?? APP}/mcp-preview.html`);
  if (!res.ok) throw new Error(`The form preview isn't available (${res.status})`);
  previewCache = { html: await res.text(), at: Date.now() };
  return previewCache.html;
}

export function mitomeMcpServer(p: Principal): McpServer {
  const server = new McpServer(
    {
      name: 'mitome',
      title: 'Mitome',
      version: '1.0.0',
      websiteUrl: APP,
      // Mitome's seal, so agents' connector lists show it rather than a blank square.
      icons: [
        { src: `${APP}/mitome-mark.png`, mimeType: 'image/png', sizes: ['512x512'] },
        { src: `${APP}/favicon.svg`, mimeType: 'image/svg+xml', sizes: ['any'] },
      ],
    },
    {
      instructions:
        'Mitome makes private forms on the Midnight network: answers are sealed in the browser and only the form’s team can read them, so you can build, publish and count, never read answers. ' +
        'Typical flow: whoami → create_form (opens a live preview) → edit_form with changes → check_form → publish_form → get_form_stats. ' +
        'Pausing, closing or reading answers happen in Mitome: use open_in_mitome to give the person a link.',
    },
  );
  const can = (scope: string) => p.scopes.has(scope);
  const needs = (scope: string) =>
    refuse(`This needs the “${scope}” permission, which this connection wasn’t given. Remove Mitome from your connectors, add it again and allow it.`);

  server.registerTool(
    'whoami',
    { title: 'Who am I', description: 'The signed-in person, their workspace, and whether their keys are set up for publishing.', annotations: READ },
    () =>
      run(async () => {
        const [[u], [w]] = await Promise.all([
          db.select({ name: user.name, email: user.email, isAnonymous: user.isAnonymous }).from(user).where(eq(user.id, p.userId)).limit(1),
          db.select({ name: organization.name }).from(organization).where(eq(organization.id, p.organizationId)).limit(1),
        ]);
        const ready = await keysReady(p);
        const data = {
          name: u?.name || null,
          email: u?.isAnonymous ? null : (u?.email ?? null),
          guest: Boolean(u?.isAnonymous),
          workspace: w?.name ?? null,
          keysReady: ready,
          setupUrl: ready ? null : `${APP}/setup`,
          // The networks this server publishes to (the first is the default).
          networks: [...networks],
          permissions: [...p.scopes].filter((s) => s.startsWith('forms:')),
        };
        return ok(
          `${data.name ?? 'You'} in ${data.workspace}.${data.guest ? ' A guest workspace (keep it with a passkey or email in Mitome).' : ''}${ready ? '' : ` Keys aren’t set up yet, so publishing waits until they open ${data.setupUrl}.`}`,
          data,
        );
      }),
  );

  server.registerTool(
    'list_forms',
    { title: 'List forms', description: 'The workspace’s forms with status and how many answers each has.', inputSchema: z.object({ archived: z.boolean().optional() }), annotations: READ },
    ({ archived }) =>
      run(async () => {
        const answers = db.select({ formId: submission.formId, n: count().as('n') }).from(submission).where(eq(submission.status, 'recorded')).groupBy(submission.formId).as('answers');
        const rows = await db
          .select({ f: form, n: answers.n })
          .from(form)
          .leftJoin(answers, eq(answers.formId, form.id))
          .where(and(eq(form.organizationId, p.organizationId), isNull(form.deletedAt), archived ? undefined : isNull(form.archivedAt)))
          .orderBy(desc(form.updatedAt))
          .limit(100);
        const forms = rows.map(({ f, n }) => ({ formId: f.id, title: f.title, status: f.status, answers: Number(n ?? 0), network: f.network, updatedAt: f.updatedAt.toISOString(), ...links(f) }));
        return ok(forms.length ? forms.map((f) => `${f.title} (${f.formId}): ${f.status}, ${f.answers} answers`).join('\n') : 'No forms yet.', { forms });
      }),
  );

  server.registerTool(
    'get_form',
    { title: 'Read a form', description: 'A form’s current draft (questions, checks, settings, theme) and revision. Never its answers.', inputSchema: z.object({ formId: z.string() }), annotations: READ },
    ({ formId }) =>
      run(async () => {
        const f = await ownForm(p, formId);
        return ok(JSON.stringify(f.draft), { formId: f.id, revision: f.revision, status: f.status, publishedVersion: f.publishedVersion, document: f.draft as Record<string, unknown>, ...links(f) });
      }),
  );

  registerAppTool(
    server,
    'create_form',
    {
      title: 'Create a form',
      description:
        'Creates a draft form and opens a live preview. Give blocks (questions, statements, checks) now or add them with edit_form. Checks: age, country, person (one real person), identity, email, account, token, wallet.',
      inputSchema: z.object({
        title: z.string().trim().min(1).max(120),
        welcome: WelcomePatch.optional(),
        blocks: z.array(BlockSchema).max(60).optional(),
        settings: SettingsPatch.optional().describe(SETTINGS_HELP),
        theme: ThemePatch.optional(),
      }),
      annotations: WRITE,
      _meta: { ui: { resourceUri: PREVIEW_URI } },
    },
    (input) =>
      run(async () => {
        if (!can('forms:write')) return needs('forms:write');
        const base = emptyForm(input.title, () => newId('frm').slice(4, 16));
        const doc = {
          ...base,
          version: FORM_DOCUMENT_VERSION,
          welcome: { ...base.welcome!, enabled: true, ...stripUndefined(input.welcome ?? {}) },
          blocks: input.blocks ?? [],
          settings: { ...base.settings, ...stripUndefined(resolveTimes((input.settings ?? {}) as SettingsInput, base.settings)) },
          theme: { ...base.theme, ...stripUndefined(input.theme ?? {}) },
        } as FormDocument;
        const [row] = await db.insert(form).values({ id: newId('frm'), organizationId: p.organizationId, slug: newSlug(), title: doc.title, draft: doc, createdBy: p.userId }).returning();
        const problems = problemsOf(doc);
        return ok(`Created “${doc.title}” (${row!.id}).${problems.length ? ` Before publishing: ${problems.join('; ')}.` : ''}`, {
          formId: row!.id,
          revision: row!.revision,
          document: doc as unknown as Record<string, unknown>,
          problems,
          ...links(row!),
        });
      }),
  );

  server.registerTool(
    'edit_form',
    {
      title: 'Edit a form',
      description:
        'Changes a draft: title, blocks (add, update, remove, move), welcome, endings, settings and theme. Pass the revision you last read; if someone else saved since, read it again. The open preview updates by itself.',
      inputSchema: z.object({ formId: z.string(), revision: z.number().int().min(1), changes: z.array(Change).min(1).max(40) }),
      annotations: WRITE,
    },
    ({ formId, revision, changes }) =>
      run(async () => {
        if (!can('forms:write')) return needs('forms:write');
        const f = await ownForm(p, formId);
        if (f.status === 'closed') return refuse('This form is closed for good. Use duplicate_form to make a copy to change.');
        let doc = f.draft as FormDocument;
        for (const c of changes) doc = applyChange(doc, c);
        const next = await saveDraft(p, formId, revision, doc);
        const problems = problemsOf(doc);
        return ok(
          `Saved (revision ${next}).${f.contractAddress ? ' People still see the published version until you publish again.' : ''}${problems.length ? ` Before publishing: ${problems.join('; ')}.` : ''}`,
          { formId, revision: next, problems, blocks: doc.blocks.map((b) => ({ id: b.id, type: b.type, title: b.title })) },
        );
      }),
  );

  server.registerTool(
    'check_form',
    { title: 'Check a form', description: 'Whether a draft is ready to publish, and what to fix first.', inputSchema: z.object({ formId: z.string() }), annotations: READ },
    ({ formId }) =>
      run(async () => {
        const f = await ownForm(p, formId);
        const problems = problemsOf(f.draft);
        if (!(await keysReady(p))) problems.push(`The workspace’s keys aren’t set up: open ${APP}/setup in a browser first`);
        return ok(problems.length ? `Not ready: ${problems.join('; ')}.` : 'Ready to publish.', { ready: problems.length === 0, problems });
      }),
  );

  registerAppTool(
    server,
    'preview_form',
    { title: 'Preview a form', description: 'Opens a live preview of a form as people will see it. It follows later edits by itself.', inputSchema: z.object({ formId: z.string() }), annotations: READ, _meta: { ui: { resourceUri: PREVIEW_URI } } },
    ({ formId }) =>
      run(async () => {
        const f = await ownForm(p, formId);
        return ok(`Showing “${f.title}”.`, { formId: f.id, revision: f.revision, document: f.draft as Record<string, unknown>, ...links(f) });
      }),
  );

  server.registerTool(
    'poll_form_draft',
    {
      title: 'Preview update',
      description: 'Used by the preview to redraw after edits.',
      inputSchema: z.object({ formId: z.string(), afterRevision: z.number().int() }),
      annotations: READ,
      _meta: { ui: { visibility: ['app'] } },
    },
    ({ formId, afterRevision }) =>
      run(async () => {
        const f = await ownForm(p, formId);
        if (f.revision <= afterRevision) return ok('unchanged', { unchanged: true, revision: f.revision });
        return ok('changed', { formId: f.id, revision: f.revision, document: f.draft as Record<string, unknown> });
      }),
  );

  server.registerTool(
    'publish_form',
    {
      title: 'Publish a form',
      description:
        `Publishes the draft. The first time, Mitome deploys the form’s own contract on Midnight (about 20 seconds) and pays the fees; after that, changes go live at once. network: ${networks.join(' or ')} (default ${networks[0]}).`,
      inputSchema: z.object({ formId: z.string(), network: z.enum(networks as [Network, ...Network[]]).optional() }),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    ({ formId, network }) =>
      run(async () => {
        if (!can('forms:publish')) return needs('forms:publish');
        await ownForm(p, formId);
        if (!(await keysReady(p))) return refuse(`Publishing needs the workspace’s keys, which are made in the browser. Ask the person to open ${APP}/setup, then try again.`);
        const result = await publishForm(formId, p.organizationId, p.userId, network);
        const f = await ownForm(p, formId);
        if (result.kind === 'version') return ok(`Published: people see version ${result.version} now. ${links(f).publicUrl}`, { ...result, ...links(f) });
        return ok(`Deploying the form’s contract on Midnight. Check get_publish_status in a few seconds. It will be at ${APP}/f/${f.slug}.`, { ...result, publicUrl: `${APP}/f/${f.slug}`, editorUrl: links(f).editorUrl });
      }),
  );

  server.registerTool(
    'get_publish_status',
    { title: 'Publishing status', description: 'Where a publish is: preparing, proving, paying, sending, confirming, live, or failed.', inputSchema: z.object({ formId: z.string() }), annotations: READ },
    ({ formId }) =>
      run(async () => {
        const f = await ownForm(p, formId);
        const job = await latestPublishJob(formId);
        const data = { status: f.status, step: job?.step ?? null, error: job?.error ?? null, network: f.network, contractAddress: f.contractAddress, ...links(f) };
        return ok(job?.status === 'failed' ? `Publishing failed: ${job.error}` : f.status === 'live' ? `Live at ${links(f).publicUrl}` : `Publishing: ${job?.step ?? 'starting'}…`, data);
      }),
  );

  server.registerTool(
    'get_form_stats',
    { title: 'Form numbers', description: 'Counts only: answers recorded on Midnight, spots left, the draw, tickets checked in. Answers themselves stay sealed.', inputSchema: z.object({ formId: z.string() }), annotations: READ },
    ({ formId }) =>
      run(async () => {
        const f = await ownForm(p, formId);
        const [[answers], [doors]] = await Promise.all([
          db.select({ n: count() }).from(submission).where(and(eq(submission.formId, f.id), eq(submission.status, 'recorded'))),
          db.select({ n: count() }).from(checkIn).where(eq(checkIn.formId, f.id)),
        ]);
        const published = f.contractAddress ? (await publishedForm(f.slug)).document : null;
        const draw = published ? await publicDraw(f.id, published) : null;
        const limit = published?.settings.responseLimit;
        const data = {
          status: f.status,
          answers: answers?.n ?? 0,
          spots: limit ? { limit, left: Math.max(0, limit - (answers?.n ?? 0)) } : null,
          draw: draw ? { state: draw.state, winners: draw.winnerCount, drawAt: draw.drawAt } : null,
          checkedIn: published?.settings.tickets ? (doors?.n ?? 0) : null,
          network: f.network,
          contractAddress: f.contractAddress,
          ...links(f),
        };
        return ok(`${f.title}: ${data.status}, ${data.answers} answers recorded on Midnight${data.spots ? `, ${data.spots.left} of ${limit} spots left` : ''}${data.checkedIn !== null ? `, ${data.checkedIn} checked in` : ''}.`, data);
      }),
  );

  server.registerTool(
    'duplicate_form',
    { title: 'Duplicate a form', description: 'A new draft copy, e.g. to change checks after answers arrived or to reuse a closed form.', inputSchema: z.object({ formId: z.string() }), annotations: WRITE },
    ({ formId }) =>
      run(async () => {
        if (!can('forms:write')) return needs('forms:write');
        const source = await ownForm(p, formId);
        const draft = { ...(source.draft as FormDocument), title: `Copy of ${source.title}`.slice(0, 120) };
        const [row] = await db.insert(form).values({ id: newId('frm'), organizationId: p.organizationId, slug: newSlug(), title: draft.title, draft, createdBy: p.userId }).returning();
        return ok(`Made “${draft.title}” (${row!.id}).`, { formId: row!.id, revision: row!.revision, ...links(row!) });
      }),
  );

  server.registerTool(
    'open_in_mitome',
    {
      title: 'Open in Mitome',
      description:
        'A link for steps only the team’s browser can do: read answers (results), pause or close (settings, signed with the owner’s key), share links and QR (share), and scan tickets at the door (check_in).',
      inputSchema: z.object({ formId: z.string(), place: z.enum(['editor', 'results', 'settings', 'share', 'check_in']) }),
      annotations: READ,
    },
    ({ formId, place }) =>
      run(async () => {
        const f = await ownForm(p, formId);
        const url = place === 'check_in' ? `${APP}/check-in/${f.id}` : place === 'editor' ? `${APP}/forms/${f.id}` : `${APP}/forms/${f.id}?tab=${place}`;
        return ok(url, { url });
      }),
  );

  registerAppResource(server, 'Form preview', PREVIEW_URI, { description: 'A live preview of a Mitome form, as people will see it.' }, async () => ({
    contents: [
      {
        uri: PREVIEW_URI,
        mimeType: RESOURCE_MIME_TYPE,
        text: await previewHtml(),
        // Covers, logos and flags load from the app; nothing else leaves the sandbox (no connectDomains: data comes through tools).
        _meta: { ui: { prefersBorder: true, csp: { resourceDomains: [new URL(APP).origin] } } },
      },
    ],
  }));

  return server;
}
