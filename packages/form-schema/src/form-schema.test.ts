// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  FormDocumentSchema,
  NO_RULES,
  canonicalRules,
  emptyForm,
  initialVariables,
  nextStep,
  pathFor,
  rulesHash,
  type FormDocument,
  type FormDocumentInput,
} from './index.js';

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

function form(overrides: Partial<FormDocumentInput> = {}): FormDocument {
  return FormDocumentSchema.parse({
    version: 1,
    title: 'Beta testers',
    blocks: [
      { id: 'q_role', type: 'single_choice', title: 'What do you do?', choices: [{ id: 'dev', label: 'Developer' }, { id: 'pm', label: 'Product' }] },
      { id: 'q_lang', type: 'short_text', title: 'Favourite language?' },
      { id: 'q_nps', type: 'opinion_scale', title: 'How likely are you to recommend us?' },
      { id: 'v_age', type: 'verification', title: 'Confirm you are over 18', check: { kind: 'age', minAge: 18 } },
      { id: 'v_country', type: 'verification', title: 'Where are you from?', check: { kind: 'country', mode: 'block', countries: ['PRK', 'IRN'] } },
    ],
    endings: [
      { id: 'end_thanks', type: 'thank_you', title: 'Thanks!' },
      { id: 'end_sorry', type: 'thank_you', title: 'Not a fit this time' },
    ],
    settings: {},
    theme: {},
    ...overrides,
  });
}

describe('form document', () => {
  it('a new form is valid and has one ending', () => {
    const doc = emptyForm('Waitlist');
    expect(doc.endings).toHaveLength(1);
    expect(doc.settings.layout).toBe('one_per_screen');
    expect(FormDocumentSchema.safeParse(doc).success).toBe(true);
  });

  it('refuses broken references, repeated ids, repeated check kinds and a close before the open', () => {
    const base = form();
    const bad = (patch: Partial<FormDocumentInput>) => FormDocumentSchema.safeParse({ ...base, ...patch }).success;
    expect(bad({ logic: [{ id: 'r_1', from: 'q_role', actions: [{ type: 'jump', to: 'nowhere' }] }] })).toBe(false);
    expect(bad({ blocks: [...base.blocks, { ...base.blocks[0]!, title: 'again' }] })).toBe(false);
    expect(bad({ blocks: [...base.blocks, { id: 'v_age2', type: 'verification', title: 'Again', check: { kind: 'age', minAge: 21 } }] })).toBe(false);
    expect(bad({ settings: { ...base.settings, opensAt: 2_000, closesAt: 1_000 } })).toBe(false);
  });
});

describe('rules hash', () => {
  it('is all zeros for a form with no checks', () => {
    expect(rulesHash(emptyForm())).toEqual(NO_RULES);
  });

  it('does not change with block order, list order, case or titles', () => {
    const a = form();
    const reordered = form({
      blocks: [
        { id: 'v_country', type: 'verification', title: 'Country check', check: { kind: 'country', mode: 'block', countries: ['IRN', 'PRK', 'PRK'] } },
        ...a.blocks.filter((b) => b.id !== 'v_country' && b.type !== 'verification'),
        { id: 'v_age', type: 'verification', title: 'Age', check: { kind: 'age', minAge: 18 } },
      ],
    });
    expect(hex(rulesHash(reordered))).toBe(hex(rulesHash(a)));
  });

  it('changes when what is enforced changes', () => {
    const a = form();
    const older = form({ blocks: a.blocks.map((b) => (b.type === 'verification' && b.check.kind === 'age' ? { ...b, check: { kind: 'age' as const, minAge: 21 } } : b)) });
    const allow = form({ blocks: a.blocks.map((b) => (b.type === 'verification' && b.check.kind === 'country' ? { ...b, check: { ...b.check, mode: 'allow' as const } } : b)) });
    expect(hex(rulesHash(older))).not.toBe(hex(rulesHash(a)));
    expect(hex(rulesHash(allow))).not.toBe(hex(rulesHash(a)));
  });

  it('follows an owner list by id, not by name', () => {
    const withList = (listId: string, name: string) =>
      form({ blocks: [{ id: 'v_email', type: 'verification', title: 'Your work email', check: { kind: 'email', mode: 'list', list: { listId, name } } }] });
    expect(hex(rulesHash(withList('list_1', 'Invitees')))).toBe(hex(rulesHash(withList('list_1', 'Renamed'))));
    expect(hex(rulesHash(withList('list_2', 'Invitees')))).not.toBe(hex(rulesHash(withList('list_1', 'Invitees'))));
    expect(canonicalRules(withList('list_1', 'Invitees'))).not.toContain('Invitees');
  });
});

describe('logic', () => {
  const withLogic = () =>
    form({
      variables: [{ id: 'var_score', name: 'score', initial: 0 }],
      logic: [
        { id: 'r_pm', from: 'q_role', conditions: [{ ref: 'q_role', operator: 'is', value: 'pm' }], actions: [{ type: 'jump', to: 'q_nps' }] },
        { id: 'r_dev', from: 'q_role', conditions: [{ ref: 'q_role', operator: 'is', value: 'dev' }], actions: [{ type: 'calculate', variable: 'var_score', op: 'add', value: 10 }] },
        {
          id: 'r_low',
          from: 'q_nps',
          match: 'any',
          conditions: [
            { ref: 'q_nps', operator: 'at_most', value: 3 },
            { ref: 'utm', operator: 'is', value: 'spam' },
          ],
          actions: [{ type: 'jump', to: 'end_sorry' }],
        },
      ],
      hiddenFields: [{ id: 'utm', name: 'utm' }],
    });

  it('jumps when a condition matches, otherwise goes in order', () => {
    const doc = withLogic();
    const vars = initialVariables(doc);
    expect(nextStep(doc, 'q_role', { answers: { q_role: 'pm' }, hidden: {}, variables: vars }).next).toBe('q_nps');
    const dev = nextStep(doc, 'q_role', { answers: { q_role: 'dev' }, hidden: {}, variables: vars });
    expect(dev.next).toBe('q_lang');
    expect(dev.variables['var_score']).toBe(10);
  });

  it('ends early on a low score or a hidden field, and at the first ending after the last block', () => {
    const doc = withLogic();
    const vars = initialVariables(doc);
    expect(nextStep(doc, 'q_nps', { answers: { q_nps: 2 }, hidden: {}, variables: vars })).toMatchObject({ next: 'end_sorry', ended: true });
    expect(nextStep(doc, 'q_nps', { answers: { q_nps: 9 }, hidden: { utm: 'spam' }, variables: vars })).toMatchObject({ next: 'end_sorry', ended: true });
    expect(nextStep(doc, 'q_nps', { answers: { q_nps: 9 }, hidden: {}, variables: vars }).next).toBe('v_age');
    expect(nextStep(doc, 'v_country', { answers: {}, hidden: {}, variables: vars })).toMatchObject({ next: 'end_thanks', ended: true });
  });

  it('works out the path for the progress bar', () => {
    const doc = withLogic();
    expect(pathFor(doc, { answers: { q_role: 'pm', q_nps: 9 }, hidden: {} })).toEqual(['q_role', 'q_nps', 'v_age', 'v_country']);
    expect(pathFor(doc, { answers: { q_role: 'dev', q_nps: 1 }, hidden: {} })).toEqual(['q_role', 'q_lang', 'q_nps']);
  });
});

describe('links in a form', () => {
  it('accept only http(s): a javascript: redirect would run on Mitome’s origin', () => {
    const base = emptyForm('Links');
    const withEnding = (url: string) => FormDocumentSchema.safeParse({ ...base, endings: [{ id: 'e1', type: 'redirect', url }] }).success;
    expect(withEnding('https://example.com/thanks')).toBe(true);
    expect(withEnding('javascript:alert(document.domain)')).toBe(false);
    expect(withEnding('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(FormDocumentSchema.safeParse({ ...base, theme: { ...base.theme, logoUrl: 'javascript:void(0)' } }).success).toBe(false);
  });
});
