# Measurements

Numbers behind the timings quoted in the docs. All taken on a **local Midnight network** (the node,
indexer and proof server in `compose.yml`) on an Apple-silicon Mac, with Compact 0.36.1, midnight-js
5.0.1 and wallet SDK 2.0.1. Nothing has been measured on Preview yet.

## Answering in the browser (2026-11-20)

From the S00 measurement page (`apps/lab`) in a Chromium browser, no wallet, no proof server.

| Measured | Result |
|---|---|
| Proof in the browser, first answer (cold) | 14.8 s (15.1 s inside an embed on another origin) |
| Proof in the browser, warm (3 runs) | 12.35 to 12.39 s |
| Proof server (Node) build, prove and seal, for comparison | 2.2 to 2.8 s |
| Answer circuit proving key (`submitChecked.prover`) | 4.0 MB (about 1 MB brotli); public parameters k=12: 0.8 MB |
| Sealed answer transaction | 5 KiB |
| Sponsor adds the DUST fee, included and indexed | 16 to 20 s |
| Deploying one form (server) | 15 to 18 s |
| Prover worker ready after the page loads | about 0.5 s |

Before the subject key and nullifier moved from SHA-256 (`persistentHash`) to Poseidon (`transientHash`),
the answer circuit's proving key was 23.5 MB at k=14 and took 55 s to prove in the browser. One SHA-256
in a circuit costs a 10.8 MB proving key; one Poseidon 0.2 MB.

Stale proofs (Midnight error 104, rebuilt automatically): 2 of about 11 answers in mixed testing, 0 of 8
in a dedicated run (`src/test/form.test.ts`, the stale-rate test).

## The form page (2026-11-21)

From the web app (`apps/web`), after the engine moved into a Web Worker.

| Measured | Result |
|---|---|
| Submit to the thank-you screen, proof already made | 0.15 s |
| Submit right after the last check (proof not ready yet) | 11.5 s, with "Making your private proof" shown |
| Sent to "Recorded on Midnight" | about 17 s |
| Respondent page first-load JavaScript (gzip) | 174 KB (form page 47 KB) |
