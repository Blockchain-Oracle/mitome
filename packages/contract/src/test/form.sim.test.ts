// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// In-memory tests: the compiled form contract runs with compact-runtime, with no
// network and no proofs (`npm run compile:fast && npm run test:sim`). Every guard
// and every "never on chain" line of SPEC.md has a test here.
import { describe, expect, it } from 'vitest';
import { x25519 } from '@noble/curves/ed25519.js';
import { Sim, assertNotInPublicState, expectRejects } from './sim.js';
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
} from '../signing.js';

const NOW = 1_800_000_000; // a fixed block time for the tests (Unix seconds)
const HOUR = 3600n;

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
  checkerSk: bigint;
  rules: Uint8Array;
}

async function deployForm(opts: { rules?: Uint8Array; closesAt?: bigint } = {}): Promise<Setup> {
  const ownerSk = newSigningKey();
  const checkerSk = newSigningKey();
  const unusedChecker = verifyingKeyOf(newSigningKey());
  const rules = opts.rules ?? random32();
  const sim = await Sim.deploy({
    contract: new Contract<FormPrivateState>(witnesses),
    ledger,
    privateState: createFormPrivateState(random32()),
    args: [random32(), verifyingKeyOf(ownerSk), [verifyingKeyOf(checkerSk), unusedChecker], rules, opts.closesAt ?? 0n, answerEncryptionKey()],
  });
  sim.at(NOW);
  return { sim, instance: bytesOfAddress(sim.address), ownerSk, checkerSk, rules };
}

/** A person's private state holding a fresh secret and a pass for this form. */
function personWithPass(s: Setup, opts: { seed?: Uint8Array; expiry?: bigint; rules?: Uint8Array; signer?: bigint } = {}) {
  const secret = random32();
  const subject = pureCircuits.subjectKey(secret);
  const pass = signPass(opts.signer ?? s.checkerSk, {
    instance: s.instance,
    rules: opts.rules ?? s.rules,
    subject,
    expiry: opts.expiry ?? BigInt(NOW) + HOUR,
    nullifierSeed: opts.seed ?? NO_NULLIFIER_SEED,
    checkerIndex: 0,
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
          args: [random32(), verifyingKeyOf(newSigningKey()), [verifyingKeyOf(newSigningKey()), verifyingKeyOf(newSigningKey())], random32(), 0n, new Uint8Array(32)],
        }),
      'Not a usable answer key',
    );
  });
});

describe('submitChecked', () => {
  it('records an answer for a valid pass, and the pass checks out off chain too', async () => {
    const s = await deployForm();
    const p = personWithPass(s);
    expect(passIsValid(p.pass, s.instance, p.subject, verifyingKeyOf(s.checkerSk))).toBe(true);
    s.sim.privateState = p.state;
    const answerKey = random32();
    const { ledger: l } = await s.sim.call('submitChecked', answerKey);
    expect(l.count).toBe(1n);
    const n = pureCircuits.nullifier(p.secret, s.instance);
    expect(l.receipts.member(n)).toBe(true);
    expect(l.receipts.lookup(n)).toEqual(answerKey);
  });

  it('rejects a second answer from the same person', async () => {
    const s = await deployForm();
    const p = personWithPass(s);
    s.sim.privateState = p.state;
    await s.sim.call('submitChecked', random32());
    await expectRejects(() => s.sim.call('submitChecked', random32()), 'already answered');
  });

  it('with a passport seed, rejects the same person from a second browser', async () => {
    const s = await deployForm();
    const seed = random32();
    s.sim.privateState = personWithPass(s, { seed }).state;
    await s.sim.call('submitChecked', random32());
    s.sim.privateState = personWithPass(s, { seed }).state; // new secret, same passport
    await expectRejects(() => s.sim.call('submitChecked', random32()), 'already answered');
  });

  it('rejects a pass signed by a key the form does not trust', async () => {
    const s = await deployForm();
    s.sim.privateState = personWithPass(s, { signer: newSigningKey() }).state;
    await expectRejects(() => s.sim.call('submitChecked', random32()), 'not valid');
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

  it('rejects an expired pass', async () => {
    const s = await deployForm();
    s.sim.privateState = personWithPass(s, { expiry: BigInt(NOW) - 1n }).state;
    await expectRejects(() => s.sim.call('submitChecked', random32()), 'expired');
  });

  it('rejects answers after the closing time', async () => {
    const s = await deployForm({ closesAt: BigInt(NOW) + 60n });
    s.sim.privateState = personWithPass(s).state;
    s.sim.at(NOW + 61);
    await expectRejects(() => s.sim.call('submitChecked', random32()), 'has closed');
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
  it('pauses with a valid owner signature, which then blocks answers', async () => {
    const s = await deployForm();
    await s.sim.call('setPhase', Phase.PAUSED, ownerSign(s, OwnerAction.SET_PHASE, ownerActionValue.phase(Phase.PAUSED)));
    expect(s.sim.ledger().phase).toBe(Phase.PAUSED);
    s.sim.privateState = personWithPass(s).state;
    await expectRejects(() => s.sim.call('submitChecked', random32()), 'not accepting');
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

  it('never removes the last answer key', async () => {
    const s = await deployForm();
    const [only] = [...s.sim.ledger().answerKeys];
    await expectRejects(
      () => s.sim.call('removeAnswerKey', only!, ownerSign(s, OwnerAction.REMOVE_ANSWER_KEY, ownerActionValue.key(only!))),
      'at least one answer key',
    );
  });
});

describe('privacy invariants (SPEC.md "never on chain")', () => {
  it('keeps the secret, subject key, passport seed and pass out of public state', async () => {
    const s = await deployForm();
    const seed = random32();
    const p = personWithPass(s, { seed });
    s.sim.privateState = p.state;
    await s.sim.call('submitChecked', random32());
    assertNotInPublicState(s.sim.ledger(), {
      'person secret': p.secret,
      'passport nullifier seed': seed,
    });
    expect(publicFields(s.sim.ledger())).not.toContain(p.subject); // the subject key (a field) is never public
  });

  it("makes the same person's answers to two forms unlinkable", async () => {
    const a = await deployForm();
    const b = await deployForm();
    const secret = random32();
    for (const s of [a, b]) {
      const pass = signPass(s.checkerSk, {
        instance: s.instance,
        rules: s.rules,
        subject: pureCircuits.subjectKey(secret),
        expiry: BigInt(NOW) + HOUR,
        nullifierSeed: NO_NULLIFIER_SEED,
        checkerIndex: 0,
      });
      s.sim.privateState = withPass(createFormPrivateState(secret), pass);
      await s.sim.call('submitChecked', random32());
    }
    const [na] = [...a.sim.ledger().receipts].map(([n]) => n);
    const [nb] = [...b.sim.ledger().receipts].map(([n]) => n);
    expect(na).not.toBe(nb);
  });
});
