// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Whether an answer can be accepted, with the message the person sees.
import { LIMITS, OTHER_CHOICE_ID, type AnswerValue, type Block } from '@mitome/form-schema';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^\+?[0-9][0-9 ()-]{5,19}$/;

export const isAnswered = (v: unknown): boolean => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0);

/** Adds https:// when a person types a bare domain. */
export const normalizeUrl = (v: string) => (/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`);

export function validDate(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  return d.getUTCFullYear() === +m[1]! && d.getUTCMonth() === +m[2]! - 1 && d.getUTCDate() === +m[3]!;
}

/** Undefined when the answer is fine; otherwise what to tell the person. */
export function problemWith(block: Block, value: AnswerValue | undefined, other: string | undefined, requiredMessage: string, file?: File): string | undefined {
  if (block.type === 'statement' || block.type === 'verification') return undefined;
  if (block.type === 'file_upload') {
    if (!file) return block.required ? requiredMessage : undefined;
    if (file.size > LIMITS.fileBytes) return `Files can be up to ${LIMITS.fileBytes / 1024 / 1024} MB`;
    if (file.size === 0) return 'That file is empty';
    return undefined;
  }
  // A required consent must be given; "No" is a real answer to a yes/no.
  if (block.type === 'consent') return block.required && value !== true ? requiredMessage : undefined;
  if (!isAnswered(value)) return block.required ? requiredMessage : undefined;
  switch (block.type) {
    case 'email':
      return EMAIL.test(String(value).trim()) ? undefined : 'Enter an email address like name@example.com';
    case 'phone':
      return PHONE.test(String(value).trim()) ? undefined : 'Enter a phone number, with the country code';
    case 'url':
      try {
        const u = new URL(normalizeUrl(String(value).trim()));
        return u.hostname.includes('.') ? undefined : 'Enter a web address like example.com';
      } catch {
        return 'Enter a web address like example.com';
      }
    case 'number': {
      const n = Number(value);
      if (!Number.isFinite(n)) return 'Enter a number';
      if (block.min !== undefined && n < block.min) return `Enter ${block.min} or more`;
      if (block.max !== undefined && n > block.max) return `Enter ${block.max} or less`;
      return undefined;
    }
    case 'short_text':
    case 'long_text': {
      const max = block.maxLength ?? (block.type === 'short_text' ? LIMITS.shortTextLength : LIMITS.longTextLength);
      return String(value).length > max ? `Keep it under ${max} characters` : undefined;
    }
    case 'multiple_choice': {
      const picked = value as string[];
      if (block.minSelected !== undefined && picked.length < block.minSelected) return `Choose at least ${block.minSelected}`;
      if (block.maxSelected !== undefined && picked.length > block.maxSelected) return `Choose at most ${block.maxSelected}`;
      if (picked.includes(OTHER_CHOICE_ID) && !other?.trim()) return 'Tell us your other answer';
      return undefined;
    }
    case 'single_choice':
      return value === OTHER_CHOICE_ID && !other?.trim() ? 'Tell us your other answer' : undefined;
    case 'date':
      return validDate(String(value)) ? undefined : 'Enter a real date';
    default:
      return undefined;
  }
}
