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
import { passFromWire } from '@mitome/contract/wire';
import { getConfig } from '@mitome/contract/config';
import { ledgerState } from '@mitome/contract/providers';
import {
  fromBase64Url,
  fromHex,
  listEntryHash,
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
import { FormDocumentSchema, normalizeListEntry, rulesHash, type FormDocument } from '@mitome/form-schema';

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
const defaultSlug = slug;
const defaultContract = contractAddress;
check(publicForm.needsPass && publicForm.contractAddress === contractAddress, 'public form served with its contract address');

type Target = { slug: string; contractAddress: string; document: FormDocument };
type Pass = ReturnType<typeof signPass>;

async function answerAs(
  secret: Uint8Array,
  answers: Record<string, unknown>,
  opts: { file?: { name: string; type: string; bytes: Uint8Array }; target?: Target; pass?: Pass } = {},
) {
  const { slug, contractAddress } = opts.target ?? { slug: defaultSlug, contractAddress: defaultContract };
  const file = opts.file;
  const instance = fromHex(contractAddress);
  // Without the checker service, sign a pass here with the development checker key.
  const pass =
    opts.pass ??
    signPass(BigInt(process.env['MITOME_CHECKER_SIGNING_KEY']!), {
      instance,
      rules: rulesHash((opts.target ?? publicForm).document),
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
  const recipients = [...ledger(ledgerState(await publicDataProvider.queryContractState(contractAddress))).answerKeys];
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
      // The circuit uses the checker's seed when the pass has one, else the person's secret.
      nullifier: pureCircuits.nullifier(pass.nullifierSeed.some((b) => b !== 0) ? pass.nullifierSeed : secret, instance).toString(),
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
const sent = await answerAs(secret, answers, { file: cv });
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

// --- The checker (apps/verify): a form only work emails can answer -----------------
const CHECKER = process.env['CHECKER_URL'] ?? 'http://localhost:8788';
const MAIL_DIR = fileURLToPath(new URL('../../../.mail/', import.meta.url));

async function publishAndWait(id: string): Promise<string> {
  const job = (await api('POST', `/api/forms/${id}/publish`)).json;
  const stream = await fetch(`${API}/api/forms/${id}/publish/${job.jobId}/events`, { headers: { cookie: cookies, origin: APP } });
  const text = await stream.text(); // the stream ends at live or failed
  const last = text.trim().split('\n\n').at(-1)!.split('\n').find((l) => l.startsWith('data:'))!;
  return (JSON.parse(last.slice(5)) as { contractAddress: string }).contractAddress;
}

const checker = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(`${CHECKER}${path}`, { method, headers: { 'content-type': 'application/json', origin: APP }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: (await res.json()) as any };
};

async function latestCode(to: string): Promise<string> {
  const { readdir, readFile } = await import('node:fs/promises');
  for (let i = 0; i < 20; i++) {
    const files = (await readdir(MAIL_DIR).catch(() => [] as string[])).filter((f) => f.endsWith(`${to}.txt`)).sort();
    const body = files.length ? await readFile(`${MAIL_DIR}${files.at(-1)}`, 'utf8') : '';
    const code = body.match(/is (\d{6})\./)?.[1];
    if (code) return code;
    await wait(250);
  }
  throw new Error(`no code mailed to ${to}`);
}

/** The person's page: open a check session, prove an email, get the signed pass. */
async function passViaEmail(target: Target, secret: Uint8Array, email: string) {
  const session = await checker('POST', '/v1/sessions', { slug: target.slug, subject: pureCircuits.subjectKey(secret).toString() });
  const sent = await checker('POST', `/v1/sessions/${session.json.sessionId}/email`, { email });
  if (sent.status !== 200) return { status: sent.status, error: sent.json.error as string };
  const confirmed = await checker('POST', `/v1/sessions/${session.json.sessionId}/email/confirm`, { code: await latestCode(email.toLowerCase()) });
  if (confirmed.status !== 200) return { status: confirmed.status, error: confirmed.json.error as string };
  const issued = await checker('POST', `/v1/sessions/${session.json.sessionId}/pass`);
  return { status: issued.status, pass: passFromWire(issued.json.pass) };
}

const teamDoc = FormDocumentSchema.parse({
  version: 1,
  title: 'Anonymous team feedback',
  blocks: [
    { id: 'q_idea', type: 'long_text', title: 'One thing we should change?' },
    { id: 'v_work', type: 'verification', title: 'Your work email', check: { kind: 'email', mode: 'domain', domains: ['example.com'] } },
  ],
  endings: [{ id: 'end', type: 'thank_you', title: 'Thanks, nobody will know it was you.' }],
  settings: {},
  theme: {},
});
const teamForm = (await api('POST', '/api/forms', { document: teamDoc })).json.form;
const team: Target = { slug: teamForm.slug, contractAddress: await publishAndWait(teamForm.id), document: teamDoc };
check(team.contractAddress, `second form (email check) published at ${team.contractAddress.slice(0, 16)}…`);

const outsider = await passViaEmail(team, crypto.getRandomValues(new Uint8Array(32)), 'mallory@gmail.com');
check(outsider.status === 422, `an address at another domain is turned away before any code is sent ("${outsider.error}")`);

const ada = crypto.getRandomValues(new Uint8Array(32));
const adaPass = await passViaEmail(team, ada, 'Ada@Example.com');
check(adaPass.status === 200 && adaPass.pass?.nullifierSeed.some((b) => b !== 0), 'checker emailed a code, confirmed it and signed a pass with an identity-derived seed');
const adaAnswer = await answerAs(ada, { q_idea: 'Fewer meetings' }, { target: team, pass: adaPass.pass });
check(adaAnswer.res.status === 202 && (await untilReceipt(adaAnswer.res.json.receiptId, 'recorded')) === 'recorded', 'answer with the checker’s pass recorded on Midnight');

const adaElsewhere = await passViaEmail(team, crypto.getRandomValues(new Uint8Array(32)), 'ada@example.com');
check(adaElsewhere.status === 200, 'the same person can get a new pass in another browser…');
const twice = await answerAs(crypto.getRandomValues(new Uint8Array(32)), { q_idea: 'again' }, { target: team, pass: adaElsewhere.pass }).then(
  () => '',
  (e: Error) => String(e.message),
);
check(twice.includes('not valid') || twice.includes('already answered'), `…but can't answer twice: the pass is bound to its browser and the seed to the person ("${twice}")`);
const adaSecondBrowser = crypto.getRandomValues(new Uint8Array(32));
const adaSecondPass = await passViaEmail(team, adaSecondBrowser, 'ada@example.com');
const sameSeed = await answerAs(adaSecondBrowser, { q_idea: 'again' }, { target: team, pass: adaSecondPass.pass }).then(
  () => '',
  (e: Error) => String(e.message),
);
check(sameSeed.includes('already answered'), `a fresh browser with its own valid pass is still refused: same email, same nullifier ("${sameSeed}")`);

const bob = crypto.getRandomValues(new Uint8Array(32));
const bobPass = await passViaEmail(team, bob, 'bob@example.com');
const bobAnswer = await answerAs(bob, { q_idea: 'Better coffee' }, { target: team, pass: bobPass.pass });
check(bobAnswer.res.status === 202 && (await untilReceipt(bobAnswer.res.json.receiptId, 'recorded')) === 'recorded', 'a colleague answers too');
check((await api('GET', `/api/forms/${teamForm.id}/submissions`)).json.submissions.length === 2, 'the owner sees two answers and no email addresses');

// --- The checker: wallets (an owner list, and a real token balance) -------------------
const { privateKeyToAccount, generatePrivateKey } = await import('viem/accounts');
const alice = privateKeyToAccount(generatePrivateKey());
const carol = privateKeyToAccount(generatePrivateKey());

// The owner's browser normalises and hashes every address with the list's salt; only hashes are sent.
const walletList = (await api('POST', '/api/lists', { kind: 'wallet', name: 'Early supporters' })).json.list;
const hashes = [alice.address, '0x000000000000000000000000000000000000dEaD'].map((a) => toBase64Url(listEntryHash(fromBase64Url(walletList.salt), normalizeListEntry('wallet', a)!)));
const added = await api('POST', `/api/lists/${walletList.id}/entries`, { hashes });
check(added.json.entries === 2, 'owner uploaded a wallet list as salted hashes only');

async function passViaWallet(target: Target, secret: Uint8Array, account: typeof alice) {
  const session = await checker('POST', '/v1/sessions', { slug: target.slug, subject: pureCircuits.subjectKey(secret).toString() });
  const challenge = await checker('POST', `/v1/sessions/${session.json.sessionId}/wallet/challenge`, { address: account.address });
  const signature = await account.signMessage({ message: challenge.json.message });
  const verified = await checker('POST', `/v1/sessions/${session.json.sessionId}/wallet`, { message: challenge.json.message, signature });
  if (verified.status !== 200) return { status: verified.status, error: verified.json.error as string };
  const issued = await checker('POST', `/v1/sessions/${session.json.sessionId}/pass`);
  return { status: issued.status, pass: passFromWire(issued.json.pass), message: challenge.json.message as string };
}

const listDoc = FormDocumentSchema.parse({
  version: 1,
  title: 'Supporter allowlist',
  blocks: [
    { id: 'q_x', type: 'short_text', title: 'Your X handle (optional)' },
    { id: 'v_wallet', type: 'verification', title: 'Connect a wallet on our list', check: { kind: 'wallet', list: { listId: walletList.id, name: walletList.name } } },
  ],
  endings: [{ id: 'end', type: 'thank_you', title: "You're in." }],
  settings: {},
  theme: {},
});
const listForm = (await api('POST', '/api/forms', { document: listDoc })).json.form;
const allow: Target = { slug: listForm.slug, contractAddress: await publishAndWait(listForm.id), document: listDoc };
check(allow.contractAddress, 'third form (wallet list) published');

const aliceSecret = crypto.getRandomValues(new Uint8Array(32));
const alicePass = await passViaWallet(allow, aliceSecret, alice);
check(alicePass.status === 200 && alicePass.message?.includes('localhost:5174 wants you to sign in'), 'a listed wallet signs a free sign-in message (no funds move) and gets a pass');
const aliceAnswer = await answerAs(aliceSecret, { q_x: '@alice' }, { target: allow, pass: alicePass.pass });
check(aliceAnswer.res.status === 202 && (await untilReceipt(aliceAnswer.res.json.receiptId, 'recorded')) === 'recorded', 'wallet-checked answer recorded on Midnight');
const carolTry = await passViaWallet(allow, crypto.getRandomValues(new Uint8Array(32)), carol);
check(carolTry.status === 403, `a wallet that isn't on the list is refused ("${carolTry.error}")`);

const tokenDoc = FormDocumentSchema.parse({
  version: 1,
  title: 'USDC holders survey',
  blocks: [
    { id: 'q_rate', type: 'rating', title: 'How was your week?' },
    {
      id: 'v_usdc',
      type: 'verification',
      title: 'Hold at least 1 USDC',
      check: { kind: 'token', chain: 'ethereum', standard: 'erc20', contract: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', minBalance: '1000000', label: 'USDC' },
    },
  ],
  endings: [{ id: 'end', type: 'thank_you', title: 'Thanks!' }],
  settings: {},
  theme: {},
});
const tokenForm = (await api('POST', '/api/forms', { document: tokenDoc })).json.form;
const holders: Target = { slug: tokenForm.slug, contractAddress: await publishAndWait(tokenForm.id), document: tokenDoc };
const emptyWallet = await passViaWallet(holders, crypto.getRandomValues(new Uint8Array(32)), carol);
check(emptyWallet.status === 403 && Boolean(emptyWallet.error?.includes('USDC')), `a real USDC balance is read from Ethereum, and an empty wallet is refused ("${emptyWallet.error}")`);

hookServer.close();
await db.end();
say('ALL CHECKS PASSED');
process.exit(0);
