// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// End to end against a running API on the local Midnight network
// (`npm run e2e -w @mitome/api`, with the API, Postgres and the local network up):
//
//   owner:  signs in with a real sign-in link (read from the database instead
//           of an inbox), sets up keys, creates and publishes a checked form
//   person: no wallet, no account: gets a pass, proves the answer, seals it to
//           the form's on-chain answer keys and sends it to the sponsor
//   owner:  sees it recorded, opens it with their own key, matches it to the
//           chain's receipt; pauses the form with a signed owner action
//   person: can't answer twice; deletes their answer
//   webhook: a signed answer.recorded delivery arrives
import http from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { randomBytes as nodeRandomBytes } from 'node:crypto';
const randomBytes = (n: number) => new Uint8Array(nodeRandomBytes(n));
import { WebSocket } from 'ws';
import { indexerPublicDataProvider } from '@midnight-ntwrk/midnight-js-indexer-public-data-provider';
import { httpClientProofProvider } from '@midnight-ntwrk/midnight-js-http-client-proof-provider';
import { NodeZkConfigProvider } from '@midnight-ntwrk/midnight-js-node-zk-config-provider';
import { inMemoryPrivateStateProvider } from '@midnight-ntwrk/testkit-js';
import { fromHex as fromHexUtil } from '@midnight-ntwrk/midnight-js-utils';
import { CompiledFormContract, ledger, pureCircuits, zkConfigPath } from '@mitome/contract';
import { createFormPrivateState, withPass } from '@mitome/contract/witnesses';
import { proveAndSeal, throwawayWalletProvider } from '@mitome/contract/walletless';
import { NO_NULLIFIER_SEED, OwnerAction, Phase, newSigningKey, ownerActionValue, signOwnerAction, signPass, verifyingKeyOf } from '@mitome/contract/signing';
import { getConfig } from '@mitome/contract/config';
import { ledgerState } from '@mitome/contract/providers';
import {
  fromBase64Url,
  fromHex,
  newAnswerKeyPair,
  newBoxKeyPair,
  newRecoveryKey,
  openAnswer,
  openFile,
  sealFile,
  sealAnswer,
  sealVault,
  sealWorkspaceSecret,
  signDeletion,
  toBase64Url,
  toHex,
} from '@mitome/crypto';
import { FormDocumentSchema, rulesHash, type FormDocument } from '@mitome/form-schema';

globalThis.WebSocket ??= WebSocket as never;
for (const file of ['../../../.env.local', '../.env']) {
  const path = fileURLToPath(new URL(file, import.meta.url));
  if (existsSync(path)) process.loadEnvFile(path);
}

const API = process.env['API_URL'] ?? 'http://localhost:8787';
const APP = 'http://localhost:5174';
const t0 = performance.now();
const say = (msg: string) => console.log(`[${((performance.now() - t0) / 1000).toFixed(1).padStart(5)}s] ${msg}`);
function check(ok: unknown, what: string): asserts ok {
  if (!ok) throw new Error(`FAILED: ${what}`);
  say(`ok  ${what}`);
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// --- A tiny client with a cookie jar ----------------------------------------
let cookies = '';
async function api<T = any>(method: string, path: string, body?: unknown, opts: { owner?: boolean } = { owner: true }): Promise<{ status: number; json: T }> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', origin: APP, ...(opts.owner && cookies ? { cookie: cookies } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'manual',
  });
  const text = await res.text();
  return { status: res.status, json: (text ? JSON.parse(text) : {}) as T };
}
const asPerson = { owner: false };

// --- Owner signs in ---------------------------------------------------------
const email = `owner+${Date.now()}@example.com`;
const signIn = await api('POST', '/api/auth/sign-in/magic-link', { email, callbackURL: `${APP}/forms` });
check(signIn.status === 200, 'sign-in link requested');
const db = new pg.Client({ connectionString: process.env['DATABASE_URL'] ?? 'postgres://mitome:mitome@127.0.0.1:5433/mitome' });
await db.connect();
const { rows } = await db.query(`select identifier from verification where value like $1 order by created_at desc limit 1`, [`%${email}%`]);
// Better Auth stores the link's token as "magic-link:<token>".
const token = String(rows[0]?.identifier ?? '').replace(/^magic-link:/, '');
check(token, 'sign-in link stored (the "email")');
const verify = await fetch(`${API}/api/auth/magic-link/verify?token=${encodeURIComponent(token)}&callbackURL=${encodeURIComponent(`${APP}/forms`)}`, { redirect: 'manual' });
cookies = verify.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
check(verify.status === 302 && verify.headers.get('location')?.startsWith(APP) && cookies.includes('mitome'), 'sign-in link opens a session and returns to the app');
const me = (await api('GET', '/api/me')).json;
check(me.workspace?.role === 'owner', `a personal workspace was made ("${me.workspace?.name}")`);

// --- Owner keys: vault, workspace owner key ---------------------------------------
const box = newBoxKeyPair();
const myOwnerSigningKey = newSigningKey();
const recovery = newRecoveryKey();
const sealed = sealVault({ boxSecretKey: box.secretKey, signingKey: myOwnerSigningKey }, recovery, me.user.id);
check((await api('PUT', '/api/vault', { sealed: toBase64Url(sealed), boxPublicKey: toBase64Url(box.publicKey) })).status === 200, 'vault stored (ciphertext only)');
const workspaceSk = newSigningKey();
const workspaceVk = verifyingKeyOf(workspaceSk);
const skBytes = new TextEncoder().encode(workspaceSk.toString());
const share = sealWorkspaceSecret(skBytes, [box.publicKey], me.workspace.id);
const created = await api('POST', '/api/workspace/keys', {
  signingPublicKey: { x: workspaceVk.x.toString(), y: workspaceVk.y.toString() },
  shares: [{ userId: me.user.id, box: toBase64Url(share) }],
});
check(created.status === 201, 'workspace owner key set up, shared to the owner only as a sealed box');

// --- Create and publish a form with an age check ----------------------------
const document: FormDocument = FormDocumentSchema.parse({
  version: 1,
  title: 'Beta tester sign-up',
  blocks: [
    { id: 'q_name', type: 'short_text', title: 'What should we call you?', required: true },
    { id: 'q_why', type: 'long_text', title: 'What would you test first?' },
    { id: 'v_age', type: 'verification', title: 'Confirm you are over 18', check: { kind: 'age', minAge: 18 } },
  ],
  endings: [{ id: 'end', type: 'thank_you', title: 'Thanks!' }],
  settings: {},
  theme: {},
});
const newForm = await api('POST', '/api/forms', { document });
check(newForm.status === 201, `form created (slug ${newForm.json.form.slug})`);
const formId: string = newForm.json.form.id;
const slug: string = newForm.json.form.slug;

const publish = await api('POST', `/api/forms/${formId}/publish`);
check(publish.status === 202 && publish.json.kind === 'deploy', 'publishing started');
const steps: string[] = [];
const sse = await fetch(`${API}/api/forms/${formId}/publish/${publish.json.jobId}/events`, { headers: { cookie: cookies, origin: APP } });
const reader = sse.body!.getReader();
let buffer = '';
let contractAddress = '';
for (let done = false; !done; ) {
  const chunk = await reader.read();
  if (chunk.done) break;
  buffer += new TextDecoder().decode(chunk.value);
  for (const block of buffer.split('\n\n').slice(0, -1)) {
    const data = block.split('\n').find((l) => l.startsWith('data:'));
    if (!data) continue;
    const event = JSON.parse(data.slice(5));
    if (steps.at(-1) !== event.step) steps.push(event.step);
    if (event.step === 'live') contractAddress = event.contractAddress;
    if (event.step === 'live' || event.step === 'failed') done = true;
  }
  buffer = buffer.slice(buffer.lastIndexOf('\n\n') + 2);
}
check(contractAddress, `form contract deployed at ${contractAddress.slice(0, 16)}… (steps: ${steps.join(' → ')})`);

// --- A person with no wallet answers ---------------------------------------------
const config = getConfig();
const zk = new NodeZkConfigProvider(zkConfigPath);
const publicDataProvider = indexerPublicDataProvider(config.indexer, config.indexerWS);
const chainLedger = async () => ledger(ledgerState(await publicDataProvider.queryContractState(contractAddress)));

const publicForm = (await api('GET', `/api/public/forms/${slug}`, undefined, asPerson)).json.form;
check(publicForm.needsPass && publicForm.contractAddress === contractAddress, 'public form served with its contract address');

async function answerAs(secret: Uint8Array, answers: Record<string, unknown>, file?: { name: string; type: string; bytes: Uint8Array }) {
  const instance = fromHex(contractAddress);
  const pass = signPass(BigInt(process.env['MITOME_CHECKER_SIGNING_KEY']!), {
    instance,
    rules: rulesHash(publicForm.document),
    subject: pureCircuits.subjectKey(secret),
    nullifierSeed: NO_NULLIFIER_SEED,
    checkerIndex: 0,
  });
  const providers = {
    publicDataProvider,
    zkConfigProvider: zk,
    proofProvider: httpClientProofProvider(config.proofServer, zk),
    walletProvider: throwawayWalletProvider(),
    privateStateProvider: inMemoryPrivateStateProvider(),
    config: { networkId: config.networkId, ttlSeconds: 3600 },
  };
  await providers.privateStateProvider.forContract(contractAddress).set('person', withPass(createFormPrivateState(secret), pass));
  const answerKey = newAnswerKeyPair();
  const sealedTx = await proveAndSeal(providers as never, {
    compiledContract: CompiledFormContract,
    contractAddress,
    circuitId: 'submitChecked',
    args: [answerKey.publicKey],
    privateStateId: 'person',
  } as never);
  // The keys answers are sealed to come from the chain, not from Mitome's server.
  const recipients = [...(await chainLedger()).answerKeys];
  // A file answer is sealed and uploaded first; the answers refer to it by id.
  let fileIds: string[] | undefined;
  if (file) {
    const upload = await fetch(`${API}/api/public/forms/${slug}/files`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', origin: APP },
      body: new Blob([sealFile(file, { formAddress: instance, answerKey, recipients }) as Uint8Array<ArrayBuffer>]),
    });
    const { fileId } = (await upload.json()) as { fileId: string };
    fileIds = [fileId];
    answers = { ...answers, q_file: { name: file.name, size: file.bytes.length, type: file.type, ref: fileId } };
  }
  const sealedAnswer = sealAnswer(answers, { formAddress: instance, answerKey, recipients });
  const res = await api(
    'POST',
    `/api/public/forms/${slug}/answers`,
    {
      tx: toBase64Url(fromHexUtil(sealedTx.txHex)),
      nullifier: pureCircuits.nullifier(secret, instance).toString(),
      answerKey: toBase64Url(answerKey.publicKey),
      box: toBase64Url(sealedAnswer.box),
      signature: toBase64Url(sealedAnswer.signature),
      fileIds,
    },
    asPerson,
  );
  return { res, answerKey, answers };
}

async function untilReceipt(id: string, want: string, maxMs = 90_000) {
  const deadline = Date.now() + maxMs;
  let status = '';
  while (Date.now() < deadline) {
    status = (await api('GET', `/api/public/receipts/${id}`, undefined, asPerson)).json.receipt.status;
    if (status === want || status === 'rejected') return status;
    await wait(1_500);
  }
  return status;
}

// Webhook receiver (development allows http://localhost URLs).
const deliveries: { headers: http.IncomingHttpHeaders; body: string }[] = [];
const hookServer = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => (body += d)).on('end', () => {
    deliveries.push({ headers: req.headers, body });
    res.writeHead(204).end();
  });
});
await new Promise<void>((r) => hookServer.listen(0, '127.0.0.1', () => r()));
const hookUrl = `http://127.0.0.1:${(hookServer.address() as { port: number }).port}/mitome`;
const hook = await api('POST', '/api/webhooks', { url: hookUrl, formId });
check(hook.status === 201 && hook.json.webhook.secret.startsWith('whsec_'), 'webhook added (secret shown once)');

const secret = crypto.getRandomValues(new Uint8Array(32));
const answers = { q_name: 'Ada', q_why: 'The passport check on my phone' };
const cv = { name: 'cv.pdf', type: 'application/pdf', bytes: randomBytes(200_000) };
const sent = await answerAs(secret, answers, cv);
check(sent.res.status === 202 && sent.res.json.status === 'sponsoring', `answer accepted at once; "Sent" (receipt ${sent.res.json.receiptId})`);
const receiptId: string = sent.res.json.receiptId;
check((await untilReceipt(receiptId, 'recorded')) === 'recorded', 'answer recorded on Midnight and matched to the chain receipt');

// --- Owner reads it --------------------------------------------------------------
const list = (await api('GET', `/api/forms/${formId}/submissions`)).json.submissions;
check(list.length === 1, 'the owner sees one response');
const opened = openAnswer(fromBase64Url(list[0].box), { formAddress: fromHex(contractAddress), answerPublicKey: fromHex(list[0].answerKey), secretKey: box.secretKey });
check(JSON.stringify(opened) === JSON.stringify(sent.answers), "the owner's own key opens it, and it says what the person wrote");
const fileRef = (opened as { q_file: { ref: string } }).q_file.ref;
const download = await fetch(`${API}/api/forms/${formId}/files/${fileRef}`, { headers: { cookie: cookies, origin: APP } });
const openedFile = openFile(new Uint8Array(await download.arrayBuffer()), { formAddress: fromHex(contractAddress), answerPublicKey: fromHex(list[0].answerKey), secretKey: box.secretKey });
check(openedFile.name === 'cv.pdf' && toHex(openedFile.bytes) === toHex(cv.bytes), "the uploaded file (200 KB, sealed in the browser) downloads and opens with the owner's key");
const strangerFile = await fetch(`${API}/api/forms/${formId}/files/${fileRef}`, { headers: { origin: APP } });
check(strangerFile.status === 401, 'nobody else can even download the sealed file');
const onChain = (await api('GET', `/api/forms/${formId}/chain?receipts=1`)).json.chain;
check(onChain.count === '1' && onChain.receipts[0].answerKey === list[0].answerKey, 'chain receipt (nullifier → answer key) matches the stored answer');
check(toHex(fromBase64Url(onChain.answerKeys[0])) === toHex(box.publicKey), "the form's on-chain answer key is the owner's key");

// --- The same person can't answer twice --------------------------------------
/** Runs an answer that the person's own browser should refuse to prove; returns the reason. */
const refusedLocally = async (s: Uint8Array) => answerAs(s, { q_name: 'again' }).then(() => '', (e: Error) => String(e.message));
const again = await refusedLocally(secret);
check(again.includes('already answered'), `a second answer is refused in the person's own browser, before anything is sent ("${again}")`);

// --- Webhook delivered and signed ----------------------------------------------
for (let i = 0; i < 20 && deliveries.length === 0; i++) await wait(1_000);
const d = deliveries[0];
check(d, 'answer.recorded webhook delivered');
const expected = createHmac('sha256', Buffer.from(hook.json.webhook.secret.replace(/^whsec_/, ''), 'base64'))
  .update(`${d.headers['webhook-id']}.${d.headers['webhook-timestamp']}.${d.body}`)
  .digest('base64');
const given = String(d.headers['webhook-signature']).replace(/^v1,/, '');
check(given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected)), 'webhook signature verifies (Standard Webhooks)');
check(JSON.parse(d.body).data.box && !d.body.includes('Ada'), 'webhook carries the sealed answer, never plaintext');

// --- Owner pauses the form with a signed action ------------------------------------
const nonce = (await chainLedger()).ownerNonce;
const signature = signOwnerAction(workspaceSk, fromHex(contractAddress), OwnerAction.SET_PHASE, ownerActionValue.phase(Phase.PAUSED), nonce);
const sigJson = { announcement: { x: signature.announcement.x.toString(), y: signature.announcement.y.toString() }, response: signature.response.toString() };
const forged = await api('POST', `/api/forms/${formId}/actions`, {
  action: 'setPhase',
  phase: 'CLOSED',
  nonce: nonce.toString(),
  signature: sigJson,
});
check(forged.status === 403, 'a signature for "pause" can\'t be used to close the form');
const pause = await api('POST', `/api/forms/${formId}/actions`, { action: 'setPhase', phase: 'PAUSED', nonce: nonce.toString(), signature: sigJson });
check(pause.status === 202, 'pause signed in the "browser" and relayed');
let actionStatus = 'running';
for (let i = 0; i < 60 && actionStatus === 'running'; i++) {
  await wait(1_500);
  actionStatus = (await api('GET', `/api/forms/${formId}/actions/${pause.json.actionId}`)).json.action.status;
}
check(actionStatus === 'done' && Phase[(await chainLedger()).phase] === 'PAUSED', 'form paused on chain');
check((await api('GET', `/api/public/forms/${slug}`, undefined, asPerson)).json.form.status === 'paused', 'the public form says it is paused');
const whilePaused = await refusedLocally(crypto.getRandomValues(new Uint8Array(32)));
check(whilePaused.includes('not accepting answers'), `a new answer is refused while paused ("${whilePaused}")`);

// --- The person deletes their answer -------------------------------------------------
const at = Math.floor(Date.now() / 1000);
const strangerDelete = await api('DELETE', `/api/public/receipts/${receiptId}`, { at, signature: toBase64Url(signDeletion({ formAddress: fromHex(contractAddress), answerKey: newAnswerKeyPair(), at })) }, asPerson);
check(strangerDelete.status === 403, "someone without the answer key can't delete it");
const del = await api('DELETE', `/api/public/receipts/${receiptId}`, { at, signature: toBase64Url(signDeletion({ formAddress: fromHex(contractAddress), answerKey: sent.answerKey, at })) }, asPerson);
check(del.status === 200, 'the person deletes their own answer with their answer key');
const afterDelete = (await api('GET', `/api/forms/${formId}/submissions`)).json.submissions[0];
check(afterDelete.deleted && afterDelete.box === null && (await chainLedger()).count === 1n, 'the sealed answer is gone; the receipt stays on chain');

hookServer.close();
await db.end();
say('ALL CHECKS PASSED');
process.exit(0);
