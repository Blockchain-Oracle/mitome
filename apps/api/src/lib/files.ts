// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Sealed file storage on a local volume (Coolify persistent storage in
// production). Everything stored here is ciphertext the server can't open.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env['FILES_DIR'] ?? fileURLToPath(new URL('../../.files', import.meta.url));
const ID = /^fil_[a-z0-9]{16}$/;

const pathFor = (id: string) => {
  if (!ID.test(id)) throw new Error('bad file id');
  return path.join(ROOT, id.slice(4, 6), id);
};

export async function putFile(id: string, bytes: Uint8Array) {
  const p = pathFor(id);
  await mkdir(path.dirname(p), { recursive: true });
  await writeFile(p, bytes, { mode: 0o600 });
}

export const getFile = async (id: string): Promise<Uint8Array> => new Uint8Array(await readFile(pathFor(id)));

export const removeFile = (id: string) => rm(pathFor(id), { force: true });
