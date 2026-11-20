// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Development only: with no email provider configured, outgoing mail is also
// written to the repo-root .mail/ folder (git-ignored), one file per message,
// so local sign-in links and codes can be opened without an inbox.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export const DEV_MAIL_DIR = process.env['DEV_MAIL_DIR'] ?? fileURLToPath(new URL('../../../.mail/', import.meta.url));

export async function writeDevMail(to: string, subject: string, text: string) {
  await mkdir(DEV_MAIL_DIR, { recursive: true });
  const name = `${Date.now()}-${to.replace(/[^a-z0-9@.+-]/gi, '_')}.txt`;
  await writeFile(`${DEV_MAIL_DIR}${name}`, `To: ${to}\nSubject: ${subject}\n\n${text}\n`, { mode: 0o600 });
}
