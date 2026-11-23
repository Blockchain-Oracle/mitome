// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// In-memory tests: the compiled form contract runs with compact-runtime, with no
// network and no proofs (`npm run compile:fast && npm run test:sim`). Every guard
// and every "never on chain" line of SPEC.md has a test here.
import { describe, expect, it } from 'vitest';
import { x25519 } from '@noble/curves/ed25519.js';
import {
  CompactTypeBytes,
  CompactTypeField,
  type JubjubPoint,
} from '@midnight-ntwrk/midnight-js-protocol/v9/compact-runtime';
import { Sim, assertNotInPublicState, expectRejects } from './sim.js';
import { formConstructorArgs } from '../form-args.js';
import { drawDigest, entryLabel, rankEntries, runDraw } from '../draw.js';
import { Contract, ledger, Phase, OwnerAction, pureCircuits, type Ledger } from '../../contract/managed/form/contract/index.js';
import { createFormPrivateState, withPass, witnesses, type FormPrivateState } from '../../contract/witnesses.js';
import {
  NO_NULLIFIER_SEED,
  newSigningKey,
  ownerActionValue,
  passIsValid,
  signOwnerAction,
  signPass,
  verifyingKeyOf,
  EMPTY_CHECKER_SLOT as NO_CHECKER,
} from '../signing.js';

const NOW = 1_800_000_000; // a fixed block time for the tests (Unix seconds)

const random32 = (): Uint8Array => crypto.getRandomValues(new Uint8Array(32));
const answerEncryptionKey = (): Uint8Array => x25519.getPublicKey(x25519.utils.randomSecretKey());
const bytesOfAddress = (address: string): Uint8Array => Uint8Array.from(Buffer.from(address, 'hex'));

/** Every field element (bigint) in a decoded ledger, including Map keys and Set members. */
function publicFields(l: unknown): bigint[] {
  const out: bigint[] = [];
  const seen = new Set<object>();
  const walk = (v: unknown): void => {
    if (typeof v === 'bigint') return void out.push(v);
    if (v === null || typeof v !== 'object' || v instanceof Uint8Array || seen.has(v)) return;
    seen.add(v);
    if (typeof (v as { [Symbol.iterator]?: unknown })[Symbol.iterator] === 'function') {
      for (const e of v as Iterable<unknown>) walk(e);
      return;
    }
    for (const k of Object.keys(v)) walk((v as Record<string, unknown>)[k]);
  };
  walk(l);
  return out;
}

interface Setup {
  sim: Sim<Contract<FormPrivateState>, FormPrivateState, Ledger>;
  instance: Uint8Array;
  ownerSk: bigint;
  /** Signing keys behind the form's two checker slots (Mitome's checker, the owner's own). */
  checkerSks: [bigint, bigint];
  rules: Uint8Array;
}

interface FormOptions {
  rules?: Uint8Array;
  opensAt?: bigint;
  closesAt?: bigint;
  /** Leave the second checker slot empty, as a form trusting only Mitome's checker does. */
  oneChecker?: boolean;
  /** Reuse an owner key, as one owner's many forms do. */
  ownerSk?: bigint;
}

const deployArgs = (o: { owner: bigint; checkers: [JubjubPoint, JubjubPoint]; rules: Uint8Array; opensAt?: bigint; closesAt?: bigint; answerKey?: Uint8Array }) =>
  formConstructorArgs({
    formId: random32(),
    ownerKey: verifyingKeyOf(o.owner),
    checkers: o.checkers,
    rules: o.rules,
    opensAt: o.opensAt,
    closesAt: o.closesAt,
    firstAnswerKey: o.answerKey ?? answerEncryptionKey(),
  });

async function deployForm(opts: FormOptions = {}): Promise<Setup> {
  const ownerSk = opts.ownerSk ?? newSigningKey();
  const checkerSks: [bigint, bigint] = [newSigningKey(), newSigningKey()];
  const rules = opts.rules ?? random32();
  const checkers: [JubjubPoint, JubjubPoint] = [verifyingKeyOf(checkerSks[0]), opts.oneChecker ? NO_CHECKER : verifyingKeyOf(checkerSks[1])];
  const sim = await Sim.deploy({
    contract: new Contract<FormPrivateState>(witnesses),
    ledger,
    privateState: createFormPrivateState(random32()),
    args: deployArgs({ owner: ownerSk, checkers, rules, opensAt: opts.opensAt, closesAt: opts.closesAt }),
  });
  sim.at(NOW);
  return { sim, instance: bytesOfAddress(sim.address), ownerSk, checkerSks, rules };
}

/** A person's private state holding a fresh secret and a pass for this form. */
function personWithPass(
  s: Setup,
  opts: { seed?: Uint8Array; rules?: Uint8Array; signer?: bigint; checkerIndex?: 0 | 1 | 2; secret?: Uint8Array } = {},
) {
  const secret = opts.secret ?? random32();
  const subject = pureCircuits.subjectKey(secret);
  const checkerIndex = opts.checkerIndex ?? 0;
  const pass = signPass(opts.signer ?? s.checkerSks[checkerIndex === 1 ? 1 : 0], {
    instance: s.instance,
    rules: opts.rules ?? s.rules,
    subject,
    nullifierSeed: opts.seed ?? NO_NULLIFIER_SEED,
    checkerIndex: checkerIndex as 0 | 1,
  });
  return { secret, subject, pass, state: withPass(createFormPrivateState(secret), pass) };
}

function ownerSign(s: Setup, action: OwnerAction, value: bigint) {
  return signOwnerAction(s.ownerSk, s.instance, action, value, s.sim.ledger().ownerNonce);
}

describe('deploy', () => {
  it('starts open with one answer key and no answers', async () => {
    const { sim } = await deployForm();
    const l = sim.ledger();
    expect(l.phase).toBe(Phase.OPEN);
    expect(l.count).toBe(0n);
    expect(l.answerKeys.size()).toBe(1n);
  });

  it('refuses a low-order answer key', async () => {
    await expectRejects(
      () =>
        Sim.deploy({
          contract: new Contract<FormPrivateState>(witnesses),
          ledger,
          privateState: createFormPrivateState(random32()),
          args: deployArgs({ owner: newSigningKey(), checkers: [verifyingKeyOf(newSigningKey()), NO_CHECKER], rules: random32(), answerKey: new Uint8Array(32) }),
        }),
      'Not a usable answer key',
    );
  });

  it('refuses a form with checks but no checker', async () => {
    await expectRejects(
      () =>
        Sim.deploy({
          contract: new Contract<FormPrivateState>(witnesses),
          ledger,
          privateState: createFormPrivateState(random32()),
          args: deployArgs({ owner: newSigningKey(), checkers: [NO_CHECKER, NO_CHECKER], rules: random32() }),
        }),
      'needs a checker',
    );
  });

  it('refuses a closing time that is not after the opening time', async () => {
    await expectRejects(() => deployForm({ opensAt: BigInt(NOW) + 100n, closesAt: BigInt(NOW) + 100n }), 'close after it opens');
  });
});

describe('submitChecked', () => {
  it('records an answer for a valid pass, and the pass checks out off chain too', async () => {
    const s = await deployForm();
    const p = personWithPass(s);
    expect(passIsValid(p.pass, s.instance, p.subject, verifyingKeyOf(s.checkerSks[0]))).toBe(true);
    s.sim.privateState = p.state;
    const answerKey = random32();
    const { ledger: l } = await s.sim.call('submitChecked', answerKey);
    expect(l.count).toBe(1n);
    const n = pureCircuits.nullifier(p.secret, s.instance);
    expect(l.receipts.member(n)).toBe(true);
    expect(l.receipts.lookup(n)).toEqual(answerKey);
  });

  it("accepts a pass from the form's second checker", async () => {
    const s = await deployForm();
    s.sim.privateState = personWithPass(s, { checkerIndex: 1 }).state;
    const { ledger: l } = await s.sim.call('submitChecked', random32());
    expect(l.count).toBe(1n);
  });

  it('rejects a second answer from the same person', async () => {
    const s = await deployForm();
    s.sim.privateState = personWithPass(s).state;
    await s.sim.call('submitChecked', random32());
    await expectRejects(() => s.sim.call('submitChecked', random32()), 'already answered');
  });

  it('with a checker-given seed, rejects the same person from a second browser', async () => {
    const s = await deployForm();
    const seed = random32();
    s.sim.privateState = personWithPass(s, { seed }).state;
    await s.sim.call('submitChecked', random32());
    s.sim.privateState = personWithPass(s, { seed }).state; // new secret, same person per the checker
    await expectRejects(() => s.sim.call('submitChecked', random32()), 'already answered');
  });

  it('rejects a pass signed by a key the form does not trust', async () => {
    const s = await deployForm();
    s.sim.privateState = personWithPass(s, { signer: newSigningKey() }).state;
    await expectRejects(() => s.sim.call('submitChecked', random32()), 'not valid');
  });

  it("rejects a pass that names the other checker's slot", async () => {
    const s = await deployForm();
    s.sim.privateState = personWithPass(s, { checkerIndex: 1, signer: s.checkerSks[0] }).state;
    await expectRejects(() => s.sim.call('submitChecked', random32()), 'not valid');
  });

  it('rejects a pass for an empty checker slot, or a slot that does not exist', async () => {
    const s = await deployForm({ oneChecker: true });
    s.sim.privateState = personWithPass(s, { checkerIndex: 1 }).state;
    await expectRejects(() => s.sim.call('submitChecked', random32()), 'Unknown checker');
    s.sim.privateState = personWithPass(s, { checkerIndex: 2 }).state;
    await expectRejects(() => s.sim.call('submitChecked', random32()), 'Unknown checker');
  });

  it("rejects someone else's pass (bound to the other person's key)", async () => {
    const s = await deployForm();
    const alice = personWithPass(s);
    const mallory = createFormPrivateState(random32());
    s.sim.privateState = withPass(mallory, alice.pass);
    await expectRejects(() => s.sim.call('submitChecked', random32()), 'not valid');
  });

  it('rejects a pass for different rules', async () => {
    const s = await deployForm();
    s.sim.privateState = personWithPass(s, { rules: random32() }).state;
    await expectRejects(() => s.sim.call('submitChecked', random32()), 'different rules');
  });

  it('rejects a pass made for another form', async () => {
    const a = await deployForm();
    const b = await deployForm({ rules: a.rules });
    b.sim.privateState = personWithPass(a).state; // signed for form a's address
    await expectRejects(() => b.sim.call('submitChecked', random32()), 'not valid');
  });

  it('is refused on an open form, and submitOpen is refused on a checked form', async () => {
    const s = await deployForm();
    s.sim.privateState = createFormPrivateState(random32());
    await expectRejects(() => s.sim.call('submitOpen', random32()), 'requires a pass');
    const open = await deployForm({ rules: new Uint8Array(32) });
    open.sim.privateState = personWithPass(open).state;
    await expectRejects(() => open.sim.call('submitChecked', random32()), 'no checks');
  });
});

describe('opening and closing times', () => {
  it('refuses answers before the opening time and accepts them from then on', async () => {
    const opensAt = BigInt(NOW) + 600n;
    const s = await deployForm({ opensAt });
    s.sim.privateState = personWithPass(s).state;
    await expectRejects(() => s.sim.call('submitChecked', random32()), "isn't open yet");
    s.sim.at(Number(opensAt));
    const { ledger: l } = await s.sim.call('submitChecked', random32());
    expect(l.count).toBe(1n);
  });

  it('refuses answers from the closing time on', async () => {
    const closesAt = BigInt(NOW) + 60n;
    const s = await deployForm({ closesAt });
    s.sim.privateState = personWithPass(s).state;
    s.sim.at(Number(closesAt));
    await expectRejects(() => s.sim.call('submitChecked', random32()), 'has closed');
  });

  it('applies to open forms too', async () => {
    const s = await deployForm({ rules: new Uint8Array(32), opensAt: BigInt(NOW) + 1n, closesAt: BigInt(NOW) + 60n });
    s.sim.privateState = createFormPrivateState(random32());
    await expectRejects(() => s.sim.call('submitOpen', random32()), "isn't open yet");
    s.sim.at(NOW + 61);
    await expectRejects(() => s.sim.call('submitOpen', random32()), 'has closed');
  });
});

describe('submitOpen', () => {
  it('records one answer per secret', async () => {
    const s = await deployForm({ rules: new Uint8Array(32) });
    s.sim.privateState = createFormPrivateState(random32());
    await s.sim.call('submitOpen', random32());
    await expectRejects(() => s.sim.call('submitOpen', random32()), 'already answered');
    s.sim.privateState = createFormPrivateState(random32());
    const { ledger: l } = await s.sim.call('submitOpen', random32());
    expect(l.count).toBe(2n);
  });
});

describe('owner actions', () => {
  it('pauses with a valid owner signature, which then blocks answers, and resumes', async () => {
    const s = await deployForm();
    await s.sim.call('setPhase', Phase.PAUSED, ownerSign(s, OwnerAction.SET_PHASE, ownerActionValue.phase(Phase.PAUSED)));
    expect(s.sim.ledger().phase).toBe(Phase.PAUSED);
    s.sim.privateState = personWithPass(s).state;
    await expectRejects(() => s.sim.call('submitChecked', random32()), 'not accepting');
    await s.sim.call('setPhase', Phase.OPEN, ownerSign(s, OwnerAction.SET_PHASE, ownerActionValue.phase(Phase.OPEN)));
    const { ledger: l } = await s.sim.call('submitChecked', random32());
    expect(l.count).toBe(1n);
  });

  it('rejects a replayed signature', async () => {
    const s = await deployForm();
    const sig = ownerSign(s, OwnerAction.SET_PHASE, ownerActionValue.phase(Phase.PAUSED));
    await s.sim.call('setPhase', Phase.PAUSED, sig);
    await expectRejects(() => s.sim.call('setPhase', Phase.PAUSED, sig), 'Only the form owner');
  });

  it('rejects a signature reused for a different phase', async () => {
    const s = await deployForm();
    const sigForPause = ownerSign(s, OwnerAction.SET_PHASE, ownerActionValue.phase(Phase.PAUSED));
    await expectRejects(() => s.sim.call('setPhase', Phase.CLOSED, sigForPause), 'Only the form owner');
  });

  it('rejects a signature reused for a different action or another form', async () => {
    const s = await deployForm();
    const k = answerEncryptionKey();
    const sigToRemove = ownerSign(s, OwnerAction.REMOVE_ANSWER_KEY, ownerActionValue.key(k));
    await expectRejects(() => s.sim.call('addAnswerKey', k, sigToRemove), 'Only the form owner');
    const other = await deployForm({ ownerSk: s.ownerSk }); // same owner, but the signature names form s
    const sigForS = ownerSign(s, OwnerAction.SET_PHASE, ownerActionValue.phase(Phase.CLOSED));
    await expectRejects(() => other.sim.call('setPhase', Phase.CLOSED, sigForS), 'Only the form owner');
  });

  it('rejects a signature from anyone else', async () => {
    const s = await deployForm();
    const sig = signOwnerAction(newSigningKey(), s.instance, OwnerAction.SET_PHASE, ownerActionValue.phase(Phase.CLOSED), 0n);
    await expectRejects(() => s.sim.call('setPhase', Phase.CLOSED, sig), 'Only the form owner');
  });

  it('cannot reopen a closed form', async () => {
    const s = await deployForm();
    await s.sim.call('setPhase', Phase.CLOSED, ownerSign(s, OwnerAction.SET_PHASE, ownerActionValue.phase(Phase.CLOSED)));
    await expectRejects(
      () => s.sim.call('setPhase', Phase.OPEN, ownerSign(s, OwnerAction.SET_PHASE, ownerActionValue.phase(Phase.OPEN))),
      'closed for good',
    );
  });

  it('adds and removes teammate answer keys', async () => {
    const s = await deployForm();
    const k = answerEncryptionKey();
    await s.sim.call('addAnswerKey', k, ownerSign(s, OwnerAction.ADD_ANSWER_KEY, ownerActionValue.key(k)));
    expect(s.sim.ledger().answerKeys.member(k)).toBe(true);
    await expectRejects(
      () => s.sim.call('addAnswerKey', k, ownerSign(s, OwnerAction.ADD_ANSWER_KEY, ownerActionValue.key(k))),
      'already added',
    );
    await s.sim.call('removeAnswerKey', k, ownerSign(s, OwnerAction.REMOVE_ANSWER_KEY, ownerActionValue.key(k)));
    expect(s.sim.ledger().answerKeys.member(k)).toBe(false);
  });

  it('refuses unusable keys, unknown keys and more than eight keys', async () => {
    const s = await deployForm();
    const zero = new Uint8Array(32);
    await expectRejects(
      () => s.sim.call('addAnswerKey', zero, ownerSign(s, OwnerAction.ADD_ANSWER_KEY, ownerActionValue.key(zero))),
      'Not a usable answer key',
    );
    const stranger = answerEncryptionKey();
    await expectRejects(
      () => s.sim.call('removeAnswerKey', stranger, ownerSign(s, OwnerAction.REMOVE_ANSWER_KEY, ownerActionValue.key(stranger))),
      'No such answer key',
    );
    for (let i = 0; i < 7; i++) {
      const k = answerEncryptionKey();
      await s.sim.call('addAnswerKey', k, ownerSign(s, OwnerAction.ADD_ANSWER_KEY, ownerActionValue.key(k)));
    }
    expect(s.sim.ledger().answerKeys.size()).toBe(8n);
    const ninth = answerEncryptionKey();
    await expectRejects(
      () => s.sim.call('addAnswerKey', ninth, ownerSign(s, OwnerAction.ADD_ANSWER_KEY, ownerActionValue.key(ninth))),
      'Too many answer keys',
    );
  });

  it('never removes the last answer key', async () => {
    const s = await deployForm();
    const [only] = [...s.sim.ledger().answerKeys];
    await expectRejects(
      () => s.sim.call('removeAnswerKey', only!, ownerSign(s, OwnerAction.REMOVE_ANSWER_KEY, ownerActionValue.key(only!))),
      'at least one answer key',
    );
  });
});

/** A call's public footprint as JSON, with the given values swapped for labels. */
function publicFootprint(proofData: unknown, replace: Record<string, Uint8Array[]>): string {
  const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
  let json = JSON.stringify(proofData, (key, v) => {
    if (v instanceof Uint8Array) return `0x${hex(v)}`;
    if (typeof v === 'bigint') return `${v}n`;
    return v;
  });
  for (const [label, parts] of Object.entries(replace)) {
    for (const part of parts) if (part.length > 0) json = json.split(`"0x${hex(part)}"`).join(`"<${label}>"`);
  }
  return json;
}

describe('fair draw', () => {
  const closesAt = BigInt(NOW) + 600n;
  const blockHash = random32();
  const digest = () => drawDigest(blockHash, 2, [5n, 9n]);

  it('records the draw once, after the closing time, with the owner\'s signature', async () => {
    const s = await deployForm({ closesAt });
    expect(s.sim.ledger().drawn).toBe(0n);
    const value = ownerActionValue.draw(digest());
    await expectRejects(() => s.sim.call('recordDraw', value, ownerSign(s, OwnerAction.RECORD_DRAW, value)), 'after the form closes');
    s.sim.at(Number(closesAt));
    await s.sim.call('recordDraw', value, ownerSign(s, OwnerAction.RECORD_DRAW, value));
    expect(s.sim.ledger().drawn).toBe(value);
    const again = ownerActionValue.draw(drawDigest(random32(), 2, [5n, 9n]));
    await expectRejects(() => s.sim.call('recordDraw', again, ownerSign(s, OwnerAction.RECORD_DRAW, again)), 'already recorded');
  });

  it('needs a closing time, the owner, and a draw signature (not another action\'s)', async () => {
    const open = await deployForm();
    const value = ownerActionValue.draw(digest());
    await expectRejects(() => open.sim.call('recordDraw', value, ownerSign(open, OwnerAction.RECORD_DRAW, value)), 'closing time');
    const s = await deployForm({ closesAt });
    s.sim.at(Number(closesAt) + 1);
    const stranger = signOwnerAction(newSigningKey(), s.instance, OwnerAction.RECORD_DRAW, value, 0n);
    await expectRejects(() => s.sim.call('recordDraw', value, stranger), 'Only the form owner');
    const reused = ownerSign(s, OwnerAction.SET_PHASE, value);
    await expectRejects(() => s.sim.call('recordDraw', value, reused), 'Only the form owner');
  });

  it('still takes answers until the closing time, and none after', async () => {
    const s = await deployForm({ closesAt });
    s.sim.privateState = personWithPass(s).state;
    await s.sim.call('submitChecked', random32());
    s.sim.at(Number(closesAt));
    s.sim.privateState = personWithPass(s).state;
    await expectRejects(() => s.sim.call('submitChecked', random32()), 'has closed');
  });
});

describe('draw rules (src/draw.ts)', () => {
  const address = random32();
  const entries = Array.from({ length: 50 }, (_, i) => BigInt(i + 1) * 7919n);

  it('gives everyone the same winners for the same block, and different winners for another block', () => {
    const block = random32();
    const a = runDraw(address, block, entries, 5);
    const b = runDraw(address, block, [...entries].reverse(), 5);
    expect(b.winners).toEqual(a.winners);
    expect(a.winners).toHaveLength(5);
    const c = runDraw(address, random32(), entries, 5);
    expect(c.winners).not.toEqual(a.winners);
  });

  it('lets everyone win when there are fewer entries than spots, and ignores duplicates', () => {
    const r = runDraw(address, random32(), [3n, 3n, 4n], 10);
    expect(r.winners.sort()).toEqual([3n, 4n]);
  });

  it('ties the fingerprint to the block, the count and the winner set (not their order)', () => {
    const block = random32();
    expect(drawDigest(block, 2, [9n, 5n])).toEqual(drawDigest(block, 2, [5n, 9n]));
    expect(drawDigest(block, 3, [5n, 9n])).not.toEqual(drawDigest(block, 2, [5n, 9n]));
    expect(drawDigest(random32(), 2, [5n, 9n])).not.toEqual(drawDigest(block, 2, [5n, 9n]));
  });

  it('ranks every entry once, 1 being the lowest ticket', () => {
    const ranked = rankEntries(random32(), entries);
    expect(ranked.map((e) => e.rank)).toEqual(entries.map((_, i) => i + 1));
    expect(entryLabel(entries[0]!)).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe('privacy invariants (SPEC.md "never on chain")', () => {
  it('keeps the secret, subject key, checker seed and pass out of public state', async () => {
    const s = await deployForm();
    const seed = random32();
    const p = personWithPass(s, { seed });
    s.sim.privateState = p.state;
    await s.sim.call('submitChecked', random32());
    assertNotInPublicState(s.sim.ledger(), {
      'person secret': p.secret,
      'checker nullifier seed': seed,
    });
    expect(publicFields(s.sim.ledger())).not.toContain(p.subject); // the subject key (a field) is never public
  });

  it("keeps the owner's and checkers' signing keys out of public state, even after owner actions", async () => {
    const s = await deployForm();
    const k = answerEncryptionKey();
    await s.sim.call('addAnswerKey', k, ownerSign(s, OwnerAction.ADD_ANSWER_KEY, ownerActionValue.key(k)));
    await s.sim.call('setPhase', Phase.PAUSED, ownerSign(s, OwnerAction.SET_PHASE, ownerActionValue.phase(Phase.PAUSED)));
    const fields = publicFields(s.sim.ledger());
    for (const secret of [s.ownerSk, ...s.checkerSks]) expect(fields).not.toContain(secret);
  });

  it('reveals nothing about which checker vouched for an answer', async () => {
    const s = await deployForm();
    const footprints: string[] = [];
    for (const checkerIndex of [0, 1] as const) {
      const p = personWithPass(s, { checkerIndex });
      s.sim.privateState = p.state;
      const answerKey = random32();
      const before = s.sim.ledger().count;
      await s.sim.call('submitChecked', answerKey);
      footprints.push(
        publicFootprint(s.sim.lastPublicData, {
          nullifier: CompactTypeField.toValue(pureCircuits.nullifier(p.secret, s.instance)),
          'answer key': new CompactTypeBytes(32).toValue(answerKey),
          count: CompactTypeField.toValue(before),
        }),
      );
    }
    expect(footprints[1]).toEqual(footprints[0]);
  });

  it("makes the same person's answers to two forms unlinkable", async () => {
    const a = await deployForm();
    const b = await deployForm();
    const secret = random32();
    for (const s of [a, b]) {
      s.sim.privateState = personWithPass(s, { secret }).state;
      await s.sim.call('submitChecked', random32());
    }
    const [na] = [...a.sim.ledger().receipts].map(([n]) => n);
    const [nb] = [...b.sim.ledger().receipts].map(([n]) => n);
    expect(na).not.toBe(nb);
  });
});
