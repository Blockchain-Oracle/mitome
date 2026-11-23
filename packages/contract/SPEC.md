# SPEC — Mitome form

<!--
The design card for the form contract, in the format of midnight-examples'
SPEC.md files. One Mitome form is one deployment of contract/form.compact.
-->

## Purpose

People answer a form and prove the things the form asks for (over a minimum
age, from an allowed country, a real and unique person, on the owner's list,
holds a token) without handing over the documents or accounts behind them.
Each person answers once. Nobody on chain learns who answered or what they
said; the form's owner reads the answers but not who gave them, and Mitome,
which stores the encrypted answers, can't read, change, forge or quietly drop
one.

## Roles

| Role | Recognised by | Can |
|---|---|---|
| Owner | a Jubjub Schnorr signature that verifies against `ownerKey`, over a message naming this form, the action, its value and `ownerNonce` | pause, resume or close the form for good; add and remove teammates' answer keys |
| Relayer | nobody: owner actions carry the owner's signature, so anyone can prove and submit them (Mitome's API does) | submit an owner action the owner signed |
| Checker | a key in `checkerKeys` (two slots; Mitome's app puts Mitome's checker in the first, and the second is free for another checker) | issue a pass: a signature over (form, rules, the person's subject key, nullifier seed) |
| Person | holds a secret whose `subjectKey` a pass names (checked forms), or any secret (open forms) | answer once |
| Sponsor | nobody: an answer is a sealed transaction any wallet can pay for | add the DUST fee to a person's sealed answer and submit it (Mitome's API does) |

## Public ledger fields

| Field | Type | Written by | Why public |
|---|---|---|---|
| `formId` | `Bytes<32>`, sealed | constructor | ties the deployment to Mitome's record of the form |
| `ownerKey` | `JubjubPoint`, sealed | constructor | owner actions verify against it; its secret half never reaches a circuit |
| `checkerKeys` | `Vector<2, JubjubPoint>`, sealed | constructor | passes verify against one of them; an unused slot holds `default<JubjubPoint>` (the identity) |
| `rulesHash` | `Bytes<32>`, sealed | constructor | a pass must name these rules, so a pass for a weaker form is useless here; all zeros means an open form with no checks |
| `opensAt` | `Uint<64>`, sealed | constructor | answers before this block time (Unix seconds) are refused; 0: open from deployment |
| `closesAt` | `Uint<64>`, sealed | constructor | answers from this block time on are refused; 0: never closes |
| `phase` | `Phase` | constructor, `setPhase` | OPEN, PAUSED or CLOSED (final) |
| `receipts` | `Map<Field, Bytes<32>>` | `submitChecked`, `submitOpen` | nullifier → answer key: one receipt per person, and the key that signed their encrypted answer, so the owner can check every stored answer against the chain |
| `count` | `Counter` | `submitChecked`, `submitOpen` | number of answers |
| `answerKeys` | `Set<Bytes<32>>` | constructor, `addAnswerKey`, `removeAnswerKey` | X25519 keys answers are encrypted to (owner and teammates, at most 8). Read from the chain, so a server can't slip in its own key |
| `ownerNonce` | `Counter` | owner actions | each owner signature names the current value, so none can be replayed |
| `drawn` | `Field` | `recordDraw` | the fair draw's fingerprint, written once after the closing time; 0 until then. Declared last, so every earlier field and circuit compiled exactly as before (forms deployed before it keep their keys) |

## Private state

A person's browser keeps `FormPrivateState`: a `secretKey: Bytes<32>` made
for this one form (a fresh secret per form keeps a person's subject keys, and
so their passes, unlinkable across forms) and, for a checked form, the `pass`
the checker returned. The owner's Jubjub signing key and X25519 answer keys
live in the owner's vault, never in contract private state.

## Circuits

| Circuit | Caller | Args | Effect | Asserts |
|---|---|---|---|---|
| constructor | Mitome's API (public arguments) | `fid`, `owner`, `checkers`, `rules`, `opens`, `closes`, `firstAnswerKey` | sets the sealed fields, adds `firstAnswerKey`, `phase = OPEN` | `A form must close after it opens`; `A form with checks needs a checker`; `Not a usable answer key` |
| `submitChecked` | person | `answerKey: Bytes<32>` | verifies the pass in-circuit; records `receipts[n] = answerKey`, increments `count` | `This form is not accepting answers`; `This form isn't open yet`; `This form has closed`; `This form has no checks; use submitOpen`; `This pass is for different rules`; `Unknown checker`; `This pass is not valid`; `You have already answered this form` |
| `submitOpen` | person | `answerKey: Bytes<32>` | records `receipts[n] = answerKey` with `n` from the person's secret, increments `count` | `This form is not accepting answers`; `This form isn't open yet`; `This form has closed`; `This form requires a pass`; `You have already answered this form` |
| `setPhase` | relayer, owner-signed | `next: Phase`, `signature` | `phase = next` | `Only the form owner can do this`; `This form is closed for good` |
| `addAnswerKey` | relayer, owner-signed | `key: Bytes<32>`, `signature` | adds `key` to `answerKeys` | `Only the form owner can do this`; `Not a usable answer key`; `Answer key already added`; `Too many answer keys` |
| `removeAnswerKey` | relayer, owner-signed | `key: Bytes<32>`, `signature` | removes `key` from `answerKeys` | `Only the form owner can do this`; `No such answer key`; `A form needs at least one answer key` |
| `recordDraw` | relayer, owner-signed | `fingerprint: Field`, `signature` | `drawn = fingerprint` | `Only the form owner can do this`; `Only a form with a closing time can hold a draw`; `The draw happens after the form closes`; `The draw is already recorded`; `Not a draw fingerprint` |
| `subjectKey` (pure) | browser, checker | `sk` | `transientHash([pad(32, "mitome:subject"), sk])`: the key a pass is bound to | — |
| `nullifier` (pure) | browser | `seed`, `instance` (the contract address) | `transientHash([pad(32, "mitome:nullifier"), seed, instance])`; `seed` is the pass's nullifier seed, or the person's secret when that is all zeros | — |
| `passMessage` (pure) | checker, browser | `instance`, `rules`, `subject`, `seed` | the 4 field elements a checker signs | — |
| `ownerMessage` (pure) | owner's browser | `instance`, `action`, `value`, `nonce` | the 4 field elements an owner signs; `value` is the new phase or `keyField(key)` | — |
| `keyField` (pure) | owner's browser | `key` | `transientHash(key)` | — |
| `isLowOrderKey` (pure) | constructor, `addAnswerKey` | `k` | whether `k` is one of the 14 low-order X25519 encodings nobody can encrypt to (from examples/voting) | — |

Signatures use the standard library's `jubjubSchnorrVerify` in-circuit and
compact-runtime's `jubjubSchnorrSign` off chain (`src/signing.ts`).

## Witnesses

| Witness | Returns | From private state |
|---|---|---|
| `secretKey` | `Bytes<32>` | `secretKey` |
| `pass` | `Pass` (`rules`, `nullifierSeed`, `checker`, `signature`) | `pass`; untrusted until its signature verifies in-circuit |

## Privacy invariants

Each line ends with the label it is checked under in `src/test/form.sim.test.ts`
(`assertNotInPublicState` keys, or the named test).

- Never on chain: the person's secret. → `person secret`
- Never on chain: the person's subject key (the hash a pass is bound to). → `publicFields(...)` check in "keeps the secret, subject key, checker seed and pass out of public state"
- Never on chain: a checker-given nullifier seed (passport per-form id, keyed hash of an email, account or wallet). → `checker nullifier seed`
- Never on chain: which of the form's checkers vouched for an answer. → "reveals nothing about which checker vouched for an answer" (compares the public transcripts of two answers)
- Never on chain: the answers themselves. They are encrypted to `answerKeys` and stored off chain; no circuit takes them as input.
- Never on chain: the owner's or checkers' signing keys. → "keeps the owner's and checkers' signing keys out of public state"
- Unlinkable on chain: the same person's answers to two forms (nullifiers are bound to `kernel.self()`). → "makes the same person's answers to two forms unlinkable"

## Accepted leaks

- Which form was answered, when (block time of each receipt) and how many
  times (`count`).
- A receipt's answer key is public. It is a one-time key made for that answer,
  so it identifies the encrypted answer it signed and nothing else.
- Everything the constructor takes is public: the owner key, checker keys,
  rules hash, opening and closing times, and the owner's and teammates'
  answer keys. An owner who reuses keys across forms links those forms to one
  workspace; forms are public pages anyway. (The "Published by" badge ties a
  form to a domain through a DNS record, not to the owner key.)
- The rules hash commits to the form's checks. The checks are shown on the form
  page, so hiding them is not a goal.
- The checker learns the identity it verified (an email, an account, a wallet,
  or for passports only the per-form pseudonym ZKPassport gives) and that it
  asked for this form. When it supplies the nullifier seed it can compute that
  identity's nullifier and so tell which receipt is theirs. It still can't read
  the answer, which is encrypted to the owner's keys.
- Mitome runs the checker and the sponsor. It sees the time a pass was issued
  and the time and network address of the sponsored submission, which can link
  a verified identity to a receipt by timing. The answer stays encrypted to the
  owner. The sealed transaction is an ordinary one, so a person could pay the
  fee from their own wallet instead; Mitome's app doesn't offer that yet.
- The owner learns every answer (by design) and that each one passed the
  form's checks, not who gave it, unless the form's own questions ask for
  identifying details.
- On an open form (no checks) "one answer" means one per browser secret:
  clearing site data allows another answer. The sponsor's rate limits are the
  defence against spam there.
- Identity and nullifier hashes use Poseidon (`transientHash`), which costs a
  fraction of SHA-256 inside a proof (4 MB answer key instead of 23.5 MB; see
  the plan's S00 results) but is not guaranteed stable across compiler
  versions. Each deployed form stays on the toolchain it was deployed with.
- A proof declares the ledger writes it makes against the state it was built
  on. If other answers change the receipts map's shape before it lands, the
  node rejects it (error 104) and the browser rebuilds it against fresh state.
- The response limit is not enforced on chain (a check that reads `count` would
  make proofs built moments earlier go stale). Mitome's sponsor enforces it.

## Fair draw

A form can hand out a fixed number of spots by draw (`settings.draw.winners`).
Circuits have no randomness, can't read block hashes and can't loop over the
receipts, so the draw is computed off chain by public rules (`src/draw.ts`)
that anyone can rerun, and the contract records its fingerprint once:

1. **Entries** are the nullifiers in `receipts`. None can be added from
   `closesAt` on (`This form has closed`).
2. **The dice roll** is block B: the first block whose timestamp is at least
   `closesAt + 60` seconds. Nobody knows B's hash before it exists.
   `seed = SHA-256("mitome:draw" ‖ contract address ‖ hash(B))`.
3. **Tickets**: each entry gets `SHA-256(seed ‖ nullifier)`; the lowest
   `winners` tickets win (everyone wins if there are fewer entries).
4. **Record**: the owner signs `recordDraw(keyField(SHA-256("mitome:draw-result"
   ‖ hash(B) ‖ winners as 4 bytes ‖ winning nullifiers sorted by value)))`.
   It can only run once, and only from `closesAt` on.
5. **Checking it**: anyone reads B (its predecessor must be older than
   `closesAt + 60`), the receipts and `drawn`, reruns steps 2–4 and compares.
   A person's browser holds its own nullifier, so it can tell "won" or "not
   this time" without asking anyone.

Accepted limits: a block producer could withhold block B to roll again (visible
as a gap, and costly); Mitome, as the fee payer, could refuse to sponsor an
entry before close (it can't add entries to a checked form without real
passes). Closing a form early with `setPhase(CLOSED)` only shrinks the pool: B
is still fixed by `closesAt`.

## Out of scope

- Editing a submitted answer. "Delete my answer" removes the encrypted answer
  from Mitome; the receipt stays on chain.
- Pass expiry. A pass is single-use and only works inside the form's own
  open/close window; a per-pass expiry would have to be disclosed and would
  date when the person was verified.
- Rotating a checker or the owner key on a live form (deploy a new form).
- Threshold decryption of answers, weighted or repeated answers.

## Test-only contracts

None.
