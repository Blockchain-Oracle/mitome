// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// CSV export, made in the owner's browser: the answers never leave it in the clear.
import type { FormDocument } from '@mitome/form-schema';
import { answerText, questionsOf } from './summarize';
import type { Response } from './use-results';

/** RFC 4180 quoting, plus a guard against spreadsheet formula injection. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(doc: FormDocument, responses: Response[]): string {
  const questions = questionsOf(doc);
  const header = ['Receipt', 'Sent at', 'Recorded on Midnight', 'Integrity', ...questions.map((q) => q.title), ...doc.hiddenFields.map((h) => h.name), ...doc.variables.map((v) => v.name), 'Seconds to answer'];
  const lines = responses.map((r) => {
    const p = r.payload;
    return [
      r.submission.id,
      r.submission.createdAt,
      r.submission.recordedAt ?? '',
      r.integrity,
      ...questions.map((q) => (p ? answerText(q, p.answers[q.id], p.other[q.id]) : '')),
      ...doc.hiddenFields.map((h) => p?.hidden[h.name] ?? ''),
      ...doc.variables.map((v) => p?.variables[v.name]?.toString() ?? ''),
      p?.seconds?.toString() ?? '',
    ];
  });
  return toCsvRows([header, ...lines]);
}

/** Rows to CSV text, with a byte-order mark so spreadsheet apps read UTF-8 names correctly. */
export const toCsvRows = (rows: unknown[][]) => '\uFEFF' + rows.map((row) => row.map((v) => cell(String(v))).join(',')).join('\r\n');

export function downloadCsv(filename: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
