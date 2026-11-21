// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Per-question summaries of opened answers (pure; shared by the summary view and CSV export).
import { OTHER_CHOICE_ID, type AnswerPayload, type Block, type FormDocument, type Question } from '@mitome/form-schema';

export type Summary =
  | { kind: 'choices'; answered: number; options: { id: string; label: string; count: number }[]; multiple: boolean }
  | { kind: 'scale'; answered: number; from: number; to: number; counts: number[]; average: number | null; nps: number | null }
  | { kind: 'yes_no'; answered: number; yes: number; no: number }
  | { kind: 'numbers'; answered: number; average: number | null; min: number | null; max: number | null }
  | { kind: 'texts'; answered: number; latest: string[] }
  | { kind: 'files'; answered: number }
  | { kind: 'consent'; answered: number; agreed: number }
  | { kind: 'check'; passed: number };

const isQuestion = (b: Block): b is Question => b.type !== 'statement' && b.type !== 'verification';

/** The questions in a document, in order, for tables and summaries. */
export const questionsOf = (doc: FormDocument) => doc.blocks.filter(isQuestion);

export function summarize(block: Block, payloads: AnswerPayload[]): Summary | null {
  if (block.type === 'statement') return null;
  // Every recorded answer passed every check: the chain refuses answers without a valid pass.
  if (block.type === 'verification') return { kind: 'check', passed: payloads.length };
  const values = payloads.map((p) => p.answers[block.id]).filter((v) => v !== undefined && v !== '');
  const answered = values.length;
  switch (block.type) {
    case 'single_choice':
    case 'multiple_choice':
    case 'dropdown': {
      const counts = new Map<string, number>();
      for (const v of values) for (const id of Array.isArray(v) ? v : [String(v)]) counts.set(id, (counts.get(id) ?? 0) + 1);
      const options = block.choices.map((c) => ({ id: c.id, label: c.label, count: counts.get(c.id) ?? 0 }));
      if ('allowOther' in block && block.allowOther) options.push({ id: OTHER_CHOICE_ID, label: 'Other', count: counts.get(OTHER_CHOICE_ID) ?? 0 });
      return { kind: 'choices', answered, options, multiple: block.type === 'multiple_choice' };
    }
    case 'rating':
    case 'opinion_scale': {
      const from = block.type === 'rating' ? 1 : block.from;
      const to = block.type === 'rating' ? block.steps : block.to;
      const nums = values.map(Number).filter((n) => Number.isFinite(n));
      const counts = Array.from({ length: to - from + 1 }, (_, i) => nums.filter((n) => n === from + i).length);
      const average = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
      // Net Promoter Score: % promoters (9-10) minus % detractors (0-6), on a 0-10 scale only.
      const nps = block.type === 'opinion_scale' && from === 0 && to === 10 && nums.length ? Math.round(((nums.filter((n) => n >= 9).length - nums.filter((n) => n <= 6).length) / nums.length) * 100) : null;
      return { kind: 'scale', answered, from, to, counts, average, nps };
    }
    case 'yes_no':
      return { kind: 'yes_no', answered, yes: values.filter((v) => v === true).length, no: values.filter((v) => v === false).length };
    case 'number': {
      const nums = values.map(Number).filter((n) => Number.isFinite(n));
      return {
        kind: 'numbers',
        answered,
        average: nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null,
        min: nums.length ? Math.min(...nums) : null,
        max: nums.length ? Math.max(...nums) : null,
      };
    }
    case 'file_upload':
      return { kind: 'files', answered };
    case 'consent':
      return { kind: 'consent', answered, agreed: values.filter((v) => v === true).length };
    default:
      return { kind: 'texts', answered, latest: values.slice(0, 5).map(String) };
  }
}

/** An answer as text, for tables and CSV. */
export function answerText(block: Block, value: unknown, other?: string): string {
  if (value === undefined || value === null || value === '') return '';
  if (block.type === 'single_choice' || block.type === 'multiple_choice' || block.type === 'dropdown') {
    const ids = Array.isArray(value) ? value.map(String) : [String(value)];
    return ids.map((id) => (id === OTHER_CHOICE_ID ? `Other: ${other ?? ''}` : (block.choices.find((c) => c.id === id)?.label ?? id))).join(', ');
  }
  if (block.type === 'yes_no') return value === true ? 'Yes' : 'No';
  if (block.type === 'consent') return value === true ? 'Agreed' : '';
  if (block.type === 'file_upload' && typeof value === 'object') return (value as { name: string }).name;
  return String(value);
}
