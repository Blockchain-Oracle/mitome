// Copies the compiled form contract's keys, zkir and manifest into public/managed/form,
// so the page serves them from its own origin (pattern: mnkit templates/ui/scripts/copy-zk.mjs).
//
// Also writes versions.json: each circuit's verifier-key hash (SHA-256 of the raw
// verifier key, the `vk` in Midnight's key locations). The prover worker uses it
// to fetch keys ahead of the first proof under the same URL the proof will ask
// for, so the warm-up download is the one the proof reuses.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

const versions = Object.fromEntries(
  readdirSync(path.join(managed, 'keys'))
    .filter((f) => f.endsWith('.verifier'))
    .map((f) => [f.replace(/\.verifier$/, ''), createHash('sha256').update(readFileSync(path.join(managed, 'keys', f))).digest('hex')]),
);
writeFileSync(path.join(out, 'versions.json'), JSON.stringify(versions, null, 2));
console.log(`[copy:zk] served from /managed/form (${Object.keys(versions).length} circuits)`);
