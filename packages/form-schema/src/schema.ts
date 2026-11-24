// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The form document: everything the editor saves and the respondent page
// renders. One schema, used by the editor (live validation), the API (every
// save and publish) and the respondent page (rendering and answer checks).
import { z } from 'zod';
import { FORM_DOCUMENT_VERSION, LIMITS } from './constants.js';

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/, "Not a valid id");
/**
 * Links in a form: http(s) only. A redirect ending runs in the person's browser
 * on Mitome's origin, so a javascript: or data: URL there would be an attack.
 */
export const webUrl = z.url({ protocol: /^https?$/, error: 'Use a web address starting with https://' });
const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => text(max).optional();

// --- Questions ---------------------------------------------------------------

const questionBase = {
  id,
  title: text(LIMITS.questionTitleLength).min(1, 'Every question needs a title'),
  description: optionalText(LIMITS.descriptionLength),
  required: z.boolean().default(false),
  /** Optional image or video shown with the question. */
  mediaUrl: webUrl.optional(),
};

const choice = z.object({ id, label: text(LIMITS.choiceLabelLength).min(1) });
const choices = z.array(choice).min(1).max(LIMITS.choices);

export const QuestionSchema = z.discriminatedUnion('type', [
  z.object({ ...questionBase, type: z.literal('short_text'), placeholder: optionalText(200), maxLength: z.number().int().min(1).max(LIMITS.shortTextLength).optional() }),
  z.object({ ...questionBase, type: z.literal('long_text'), placeholder: optionalText(200), maxLength: z.number().int().min(1).max(LIMITS.longTextLength).optional() }),
  z.object({ ...questionBase, type: z.literal('email'), placeholder: optionalText(200) }),
  z.object({ ...questionBase, type: z.literal('phone'), defaultCountry: z.string().regex(/^[A-Z]{2}$/).optional() }),
  z.object({ ...questionBase, type: z.literal('url'), placeholder: optionalText(200) }),
  z.object({ ...questionBase, type: z.literal('number'), min: z.number().optional(), max: z.number().optional() }),
  z.object({ ...questionBase, type: z.literal('single_choice'), choices, allowOther: z.boolean().default(false), shuffle: z.boolean().default(false) }),
  z.object({
    ...questionBase,
    type: z.literal('multiple_choice'),
    choices,
    allowOther: z.boolean().default(false),
    shuffle: z.boolean().default(false),
    minSelected: z.number().int().min(0).optional(),
    maxSelected: z.number().int().min(1).optional(),
  }),
  z.object({ ...questionBase, type: z.literal('dropdown'), choices }),
  z.object({ ...questionBase, type: z.literal('yes_no') }),
  z.object({
    ...questionBase,
    type: z.literal('rating'),
    steps: z.number().int().min(LIMITS.ratingSteps.min).max(LIMITS.ratingSteps.max).default(5),
    shape: z.enum(['star', 'heart', 'thumb', 'number']).default('star'),
  }),
  z.object({
    ...questionBase,
    type: z.literal('opinion_scale'),
    /** 0..10 is the Net Promoter Score scale. */
    from: z.union([z.literal(0), z.literal(1)]).default(0),
    to: z.number().int().min(5).max(10).default(10),
    labels: z.object({ start: optionalText(60), middle: optionalText(60), end: optionalText(60) }).default({}),
  }),
  z.object({ ...questionBase, type: z.literal('date'), format: z.enum(['DMY', 'MDY', 'YMD']).default('DMY') }),
  z.object({
    ...questionBase,
    type: z.literal('file_upload'),
    accept: z.array(z.string().regex(/^(\.[a-z0-9]+|[a-z]+\/[a-z0-9.+*-]+)$/i)).max(20).default([]),
  }),
  z.object({ ...questionBase, type: z.literal('consent'), statement: text(LIMITS.descriptionLength).min(1) }),
]);
export type Question = z.infer<typeof QuestionSchema>;
export type QuestionType = Question['type'];

/** Text between questions; nothing to answer. */
export const StatementSchema = z.object({
  id,
  type: z.literal('statement'),
  title: text(LIMITS.questionTitleLength).min(1),
  description: optionalText(LIMITS.descriptionLength),
  buttonLabel: optionalText(40),
});

// --- Verification blocks ---------------------------------------------------
//
// Each is a step the person passes before Submit. Passport checks (age,
// country, real person, identity) are proven with one ZKPassport scan; the
// others each have their own step. The checker issues one pass covering all of
// a form's checks, and the pass names the rules hash (rules.ts).

const countryCode = z.string().regex(/^[A-Z]{3}$/, 'Use ISO 3166-1 alpha-3 country codes');
const evmAddress = z.string().regex(/^0x[0-9a-fA-F]{40}$/, 'Not an Ethereum address');
/** A list the owner uploaded (emails, handles, wallets); stored as keyed hashes, referenced by id. */
const listRef = z.object({ listId: id, name: text(80).min(1) });

export const CheckSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('age'), minAge: z.number().int().min(LIMITS.minAge).max(LIMITS.maxAge) }),
  z.object({
    kind: z.literal('country'),
    /** "allow": only these nationalities; "block": anyone but these. */
    mode: z.enum(['allow', 'block']),
    countries: z.array(countryCode).min(1).max(LIMITS.countries),
  }),
  /** One real person, once: the passport's per-form unique identifier. */
  z.object({ kind: z.literal('person') }),
  /** A valid identity document; optionally not on sanctions lists and a live face match. */
  z.object({ kind: z.literal('identity'), sanctions: z.boolean().default(true), faceMatch: z.boolean().default(false) }),
  z.object({
    kind: z.literal('email'),
    /** "domain": an address at one of these domains; "list": on the owner's list. */
    mode: z.enum(['domain', 'list']),
    domains: z.array(z.string().regex(/^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/i)).max(50).optional(),
    list: listRef.optional(),
  }),
  z.object({
    kind: z.literal('account'),
    providers: z.array(z.enum(['github', 'discord', 'x'])).min(1),
    list: listRef.optional(),
  }),
  z.object({
    kind: z.literal('token'),
    chain: z.enum(['ethereum', 'base']),
    standard: z.enum(['erc20', 'erc721']),
    contract: evmAddress,
    /** In the token's smallest unit, as a decimal string. */
    minBalance: z.string().regex(/^[0-9]{1,78}$/).default('1'),
    label: text(80).min(1),
  }),
  z.object({ kind: z.literal('wallet'), list: listRef }),
]);
export type Check = z.infer<typeof CheckSchema>;
export type CheckKind = Check['kind'];

export const VerificationBlockSchema = z.object({
  id,
  type: z.literal('verification'),
  title: text(LIMITS.questionTitleLength).min(1),
  description: optionalText(LIMITS.descriptionLength),
  check: CheckSchema,
});
export type VerificationBlock = z.infer<typeof VerificationBlockSchema>;

export const BlockSchema = z.union([QuestionSchema, StatementSchema, VerificationBlockSchema]);
export type Block = z.infer<typeof BlockSchema>;

// --- Welcome, endings, hidden fields ---------------------------------------

export const WelcomeSchema = z.object({
  enabled: z.boolean().default(true),
  title: text(LIMITS.questionTitleLength),
  description: optionalText(LIMITS.descriptionLength),
  buttonLabel: text(40).default('Start'),
});

export const EndingSchema = z.discriminatedUnion('type', [
  z.object({ id, type: z.literal('thank_you'), title: text(LIMITS.questionTitleLength).min(1), description: optionalText(LIMITS.descriptionLength) }),
  z.object({ id, type: z.literal('redirect'), url: webUrl }),
]);
export type Ending = z.infer<typeof EndingSchema>;

/** Values taken from the form link's query string (?ref=twitter), stored with the answer. */
export const HiddenFieldSchema = z.object({ id, name: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/) });

// --- Logic -----------------------------------------------------------------

export const OPERATORS = [
  'is',
  'is_not',
  'contains',
  'does_not_contain',
  'starts_with',
  'ends_with',
  'greater_than',
  'less_than',
  'at_least',
  'at_most',
  'is_answered',
  'is_not_answered',
  'includes_any',
  'includes_all',
] as const;
export type Operator = (typeof OPERATORS)[number];

const operand = z.union([z.string().max(LIMITS.shortTextLength), z.number(), z.boolean(), z.array(z.string()).max(LIMITS.choices)]);

export const ConditionSchema = z.object({
  /** A question id, a hidden field id or a variable id. */
  ref: id,
  operator: z.enum(OPERATORS),
  value: operand.optional(),
});
export type Condition = z.infer<typeof ConditionSchema>;

export const VariableSchema = z.object({ id, name: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/), initial: z.number().default(0) });
export type Variable = z.infer<typeof VariableSchema>;

export const ActionSchema = z.discriminatedUnion('type', [
  /** Go to a block or an ending. */
  z.object({ type: z.literal('jump'), to: id }),
  z.object({ type: z.literal('calculate'), variable: id, op: z.enum(['add', 'subtract', 'multiply', 'divide', 'set']), value: z.number() }),
]);
export type Action = z.infer<typeof ActionSchema>;

export const LogicRuleSchema = z.object({
  id,
  /** Runs when the person leaves this block. */
  from: id,
  match: z.enum(['all', 'any']).default('all'),
  /** No conditions: always. */
  conditions: z.array(ConditionSchema).max(LIMITS.conditionsPerRule).default([]),
  actions: z.array(ActionSchema).min(1).max(10),
});
export type LogicRule = z.infer<typeof LogicRuleSchema>;

// --- Settings and theme ------------------------------------------------------

export const SettingsSchema = z.object({
  /** Unix seconds; enforced by the form contract. */
  opensAt: z.number().int().positive().optional(),
  closesAt: z.number().int().positive().optional(),
  /** Enforced by Mitome's sponsor (an on-chain check would make early proofs go stale). */
  responseLimit: z.number().int().min(1).max(1_000_000).optional(),
  closedMessage: text(LIMITS.descriptionLength).default('This form is no longer accepting answers.'),
  /** Shown once `responseLimit` is reached. */
  fullMessage: text(LIMITS.descriptionLength).default('It has all the answers it needs. Thanks for stopping by.'),
  /**
   * Fair entry by draw: after `closesAt`, `winners` entries are drawn from a dice roll nobody knows in
   * advance (the next Midnight block), by public rules anyone can rerun (packages/contract SPEC.md, "Fair draw").
   */
  draw: z.object({ winners: z.number().int().min(1).max(10_000) }).optional(),
  /** The event a form lets people into: shown on the welcome screen, the ticket and the entries page. */
  event: z
    .object({
      /** Unix seconds. */
      startsAt: z.number().int().positive(),
      endsAt: z.number().int().positive().optional(),
      /** A venue and address, or "Online". */
      place: optionalText(200),
      /** The organiser's time zone (IANA, e.g. "Africa/Lagos"): times show in it, labelled, with the viewer's own time beside. */
      timeZone: z.string().max(64).regex(/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/).optional(),
    })
    .optional(),
  /**
   * Each spot gets a ticket to scan at the door: the draw's winners, or every recorded entry when there's no
   * draw (a response limit makes those first come). Each ticket works once.
   */
  tickets: z.boolean().default(false),
  /**
   * Plus-ones: how many guests each ticket may bring besides its holder (0–9). One code gets the group in; the
   * door counts heads. Guest names, if the form asks, stay sealed with the answer.
   */
  guests: z.number().int().min(0).max(9).optional(),
  /** How people reach the organiser (an email, a link or a handle), shown on receipts and after entering. */
  contact: optionalText(200),
  layout: z.enum(['one_per_screen', 'single_page']).default('one_per_screen'),
  progressBar: z.boolean().default(true),
  allowBack: z.boolean().default(true),
  /** UI strings, so a form can be in any language. */
  strings: z
    .object({
      next: text(30).default('OK'),
      submit: text(30).default('Submit'),
      required: text(80).default('Please answer this question'),
      otherChoice: text(30).default('Other'),
    })
    .default({ next: 'OK', submit: 'Submit', required: 'Please answer this question', otherChoice: 'Other' }),
});
export type Settings = z.infer<typeof SettingsSchema>;

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const ThemeSchema = z.object({
  preset: z.string().max(40).default('mitome'),
  mode: z.enum(['light', 'dark']).default('light'),
  colors: z
    .object({ background: hexColor, text: hexColor, accent: hexColor, buttonText: hexColor })
    .default({ background: '#ffffff', text: '#171717', accent: '#171717', buttonText: '#ffffff' }),
  font: z.string().max(60).default('Geist'),
  logoUrl: webUrl.optional(),
  backgroundImageUrl: webUrl.optional(),
  /**
   * The cover at the top of the welcome screen and on the ticket: one of Mitome's own covers
   * (`/covers/<name>.svg`, a path) or an image on the web.
   */
  coverImageUrl: z.union([webUrl, z.string().regex(/^\/covers\/[a-z0-9-]+\.(svg|webp|jpg|png)$/)]).optional(),
  radius: z.enum(['none', 'small', 'medium', 'large', 'full']).default('medium'),
});
export type Theme = z.infer<typeof ThemeSchema>;

// --- The document ------------------------------------------------------------

export const FormDocumentSchema = z
  .object({
    version: z.literal(FORM_DOCUMENT_VERSION),
    title: text(LIMITS.titleLength).min(1, 'Give the form a title'),
    welcome: WelcomeSchema.optional(),
    blocks: z.array(BlockSchema).max(LIMITS.blocks),
    endings: z.array(EndingSchema).min(1).max(LIMITS.endings),
    hiddenFields: z.array(HiddenFieldSchema).max(LIMITS.hiddenFields).default([]),
    variables: z.array(VariableSchema).max(LIMITS.variables).default([]),
    logic: z.array(LogicRuleSchema).max(LIMITS.logicRules).default([]),
    settings: SettingsSchema,
    theme: ThemeSchema,
  })
  .superRefine((doc, ctx) => {
    const ids = new Set<string>();
    const all = [...doc.blocks.map((b) => b.id), ...doc.endings.map((e) => e.id), ...doc.hiddenFields.map((h) => h.id), ...doc.variables.map((v) => v.id)];
    for (const i of all) {
      if (ids.has(i)) ctx.addIssue({ code: 'custom', message: `Two items share the id ${i}` });
      ids.add(i);
    }
    const targets = new Set([...doc.blocks.map((b) => b.id), ...doc.endings.map((e) => e.id)]);
    const variables = new Set(doc.variables.map((v) => v.id));
    for (const rule of doc.logic) {
      if (!targets.has(rule.from)) ctx.addIssue({ code: 'custom', message: `A logic rule starts from a block that doesn't exist`, path: ['logic', rule.id] });
      for (const a of rule.actions) {
        if (a.type === 'jump' && !targets.has(a.to)) ctx.addIssue({ code: 'custom', message: `A logic rule jumps to a block that doesn't exist`, path: ['logic', rule.id] });
        if (a.type === 'calculate' && !variables.has(a.variable)) ctx.addIssue({ code: 'custom', message: `A logic rule uses a variable that doesn't exist`, path: ['logic', rule.id] });
      }
    }
    for (const b of doc.blocks) {
      if (b.type !== 'verification') continue;
      const c = b.check;
      const at = ['blocks', b.id];
      if (c.kind === 'email' && c.mode === 'domain' && !c.domains?.length) ctx.addIssue({ code: 'custom', message: 'Add at least one email domain', path: at });
      if (c.kind === 'email' && c.mode === 'list' && !c.list) ctx.addIssue({ code: 'custom', message: 'Choose the email list to check against', path: at });
    }
    const names = doc.hiddenFields.map((h) => h.name);
    if (new Set(names).size !== names.length) ctx.addIssue({ code: 'custom', message: 'Two hidden fields share a name', path: ['hiddenFields'] });
    for (const b of doc.blocks) {
      if (b.type === 'multiple_choice' && b.minSelected !== undefined && b.maxSelected !== undefined && b.minSelected > b.maxSelected)
        ctx.addIssue({ code: 'custom', message: 'The fewest picks can’t be more than the most', path: ['blocks', b.id] });
    }
    const kinds = doc.blocks.filter((b) => b.type === 'verification').map((b) => b.check.kind);
    if (new Set(kinds).size !== kinds.length) ctx.addIssue({ code: 'custom', message: 'Each kind of check can appear once per form', path: ['blocks'] });
    const { opensAt, closesAt } = doc.settings;
    if (opensAt && closesAt && closesAt <= opensAt) ctx.addIssue({ code: 'custom', message: 'The form must close after it opens', path: ['settings', 'closesAt'] });
    if (doc.settings.draw && !closesAt) ctx.addIssue({ code: 'custom', message: 'A draw needs a closing time: winners are drawn right after it', path: ['settings', 'closesAt'] });
    const ev = doc.settings.event;
    if (ev?.endsAt && ev.endsAt <= ev.startsAt) ctx.addIssue({ code: 'custom', message: 'The event must end after it starts', path: ['settings', 'event'] });
  });
export type FormDocument = z.infer<typeof FormDocumentSchema>;
export type FormDocumentInput = z.input<typeof FormDocumentSchema>;

/** A new, empty form: one thank-you ending, default settings and theme. */
export function emptyForm(title = 'Untitled form', newId: () => string = () => crypto.randomUUID().slice(0, 12)): FormDocument {
  return FormDocumentSchema.parse({
    version: FORM_DOCUMENT_VERSION,
    title,
    welcome: { enabled: false, title },
    blocks: [],
    endings: [{ id: newId(), type: 'thank_you', title: 'Thanks, your answer is in.' }],
    settings: {},
    theme: {},
  });
}
