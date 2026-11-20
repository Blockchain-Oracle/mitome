// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Where the person goes next. Runs in the respondent page (and in the editor's
// preview). Rules attached to a block run, in order, when the person leaves
// it: every matching rule applies its calculations, and the first jump of the
// first matching rule decides the next block. With no jump, the next block in
// order; after the last block, the first ending.
//
// Answer values: text questions give strings ('YYYY-MM-DD' for dates), numbers
// for number, rating and opinion scale, booleans for yes/no and consent, a
// choice id for single choice and dropdown, choice ids for multiple choice
// ('other' when the person typed their own), and a file descriptor for uploads.
import type { Condition, FormDocument, LogicRule, Operator } from './schema.js';

export type FileAnswer = { name: string; size: number; type: string; ref: string };
export type AnswerValue = string | number | boolean | string[] | FileAnswer;
export type Answers = Record<string, AnswerValue | undefined>;

export const OTHER_CHOICE_ID = 'other';

export interface LogicState {
  answers: Answers;
  /** Values from the link's query string, by hidden field id. */
  hidden: Record<string, string>;
  /** Calculated variables, by variable id. */
  variables: Record<string, number>;
}

export const initialVariables = (doc: Pick<FormDocument, 'variables'>): Record<string, number> =>
  Object.fromEntries(doc.variables.map((v) => [v.id, v.initial]));

const isAnswered = (v: unknown): boolean => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0);
const lower = (v: unknown) => String(v).toLowerCase();
const asList = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : v === undefined ? [] : [String(v)]);

function compare(a: unknown, b: unknown): number | undefined {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'string' && typeof b === 'number' && a.trim() !== '' && !Number.isNaN(Number(a))) return Number(a) - b;
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0; // ISO dates compare as text
  return undefined;
}

export function evaluateCondition(c: Condition, state: LogicState): boolean {
  const actual: unknown = state.answers[c.ref] ?? state.hidden[c.ref] ?? state.variables[c.ref];
  const expected = c.value;
  const op: Operator = c.operator;
  switch (op) {
    case 'is_answered':
      return isAnswered(actual);
    case 'is_not_answered':
      return !isAnswered(actual);
    case 'is':
    case 'is_not': {
      let same: boolean;
      if (Array.isArray(actual) || Array.isArray(expected)) {
        const a = new Set(asList(actual));
        const b = new Set(asList(expected));
        same = a.size === b.size && [...a].every((x) => b.has(x));
      } else if (typeof actual === 'string' && typeof expected === 'string') same = actual.trim().toLowerCase() === expected.trim().toLowerCase();
      else same = actual === expected;
      return op === 'is' ? same : !same;
    }
    case 'contains':
    case 'does_not_contain': {
      const has = Array.isArray(actual) ? asList(actual).includes(String(expected)) : isAnswered(actual) && lower(actual).includes(lower(expected));
      return op === 'contains' ? has : !has;
    }
    case 'starts_with':
      return isAnswered(actual) && lower(actual).startsWith(lower(expected));
    case 'ends_with':
      return isAnswered(actual) && lower(actual).endsWith(lower(expected));
    case 'greater_than':
    case 'less_than':
    case 'at_least':
    case 'at_most': {
      const d = compare(actual, expected);
      if (d === undefined) return false;
      return op === 'greater_than' ? d > 0 : op === 'less_than' ? d < 0 : op === 'at_least' ? d >= 0 : d <= 0;
    }
    case 'includes_any':
      return asList(expected).some((x) => asList(actual).includes(x));
    case 'includes_all':
      return asList(expected).every((x) => asList(actual).includes(x));
  }
}

export const ruleMatches = (rule: LogicRule, state: LogicState): boolean =>
  rule.conditions.length === 0 ||
  (rule.match === 'all' ? rule.conditions.every((c) => evaluateCondition(c, state)) : rule.conditions.some((c) => evaluateCondition(c, state)));

function calculate(current: number, op: 'add' | 'subtract' | 'multiply' | 'divide' | 'set', value: number): number {
  switch (op) {
    case 'add':
      return current + value;
    case 'subtract':
      return current - value;
    case 'multiply':
      return current * value;
    case 'divide':
      return value === 0 ? current : current / value;
    case 'set':
      return value;
  }
}

export interface Step {
  /** The next block id, or an ending id. */
  next: string;
  /** True when `next` is an ending. */
  ended: boolean;
  variables: Record<string, number>;
}

/** Where the person goes after `fromId` (a block id), given what they answered. */
export function nextStep(doc: Pick<FormDocument, 'blocks' | 'endings' | 'logic'>, fromId: string, state: LogicState): Step {
  let variables = { ...state.variables };
  let jump: string | undefined;
  for (const rule of doc.logic) {
    if (rule.from !== fromId || !ruleMatches(rule, { ...state, variables })) continue;
    for (const action of rule.actions) {
      if (action.type === 'calculate') variables = { ...variables, [action.variable]: calculate(variables[action.variable] ?? 0, action.op, action.value) };
      else jump ??= action.to;
    }
  }
  const endingIds = new Set(doc.endings.map((e) => e.id));
  if (jump !== undefined) return { next: jump, ended: endingIds.has(jump), variables };
  const index = doc.blocks.findIndex((b) => b.id === fromId);
  const following = index >= 0 ? doc.blocks[index + 1] : undefined;
  if (following) return { next: following.id, ended: false, variables };
  return { next: doc.endings[0]!.id, ended: true, variables };
}

/**
 * The blocks this person will see from the start, given their answers so far
 * (answers not yet given count as unanswered). Used for the progress bar.
 */
export function pathFor(doc: Pick<FormDocument, 'blocks' | 'endings' | 'logic' | 'variables'>, state: Omit<LogicState, 'variables'>): string[] {
  const path: string[] = [];
  const first = doc.blocks[0];
  if (!first) return path;
  let current = first.id;
  let variables = initialVariables(doc);
  const seen = new Set<string>();
  while (!seen.has(current)) {
    seen.add(current);
    path.push(current);
    const step = nextStep(doc, current, { ...state, variables });
    if (step.ended) break;
    current = step.next;
    variables = step.variables;
  }
  return path;
}
