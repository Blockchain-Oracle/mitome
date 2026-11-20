// Copies the compiled form contract's keys, zkir and manifest into public/managed/form,
// so the page serves them from its own origin (pattern: mnkit templates/ui/scripts/copy-zk.mjs).
import { cpSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const managed = path.resolve(here, '../../../packages/contract/contract/managed/form');
const out = path.resolve(here, '../public/managed/form');

for (const dir of ['keys', 'zkir', 'compiler']) {
  if (!existsSync(path.join(managed, dir))) {
    console.error(`[copy:zk] ${path.join(managed, dir)} not found. Compile first: npm run compile -w @mitome/contract`);
    process.exit(1);
  }
}
rmSync(out, { recursive: true, force: true });
for (const dir of ['keys', 'zkir', 'compiler']) cpSync(path.join(managed, dir), path.join(out, dir), { recursive: true });
console.log(`[copy:zk] served from /managed/form`);
