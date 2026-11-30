// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Everything the respondent page does, as one hook: where the person is, what
// they answered, their checks, the proof made in the background, and Submit.
// The page components only render what this returns.
//
// Timing (S00 decision 4): Midnight's libraries start loading once the form has
// painted; the answer is proven at once for forms without checks, or right
// after the last check passes; at Submit only sealing and sending are left.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  initialVariables,
  nextStep,
  pathFor,
  type AnswerPayload,
  type AnswerValue,
  type Answers,
  type CheckKind,
  type FormDocument,
} from '@mitome/form-schema';
import type { WirePass } from '@mitome/contract/wire';
import { ApiError, publicApi } from '@/lib/api';
import type { Engine, Prepared } from './engine';
import { checker, type SessionInfo } from './checker';
import { answerForForm, clearProgress, pendingFor, progressFor, saveProgress, type Progress, type SentAnswer } from './local-store';
import { sendPending } from './send';
import { problemWith } from './validate';
import type { ProofStage, PublicForm, Receipt, ReceiptStatus } from './types';

export type Mode = 'live' | 'preview';

export type Screen = { kind: 'welcome' } | { kind: 'block'; id: string } | { kind: 'ending'; id: string };

/** Why this person can't answer right now. */
export type Blocker =
  | { kind: 'answered'; receiptId?: string }
  | { kind: 'paused' }
  | { kind: 'closed' }
  | { kind: 'not_open'; opensAt: number }
  | { kind: 'full' }
  | { kind: 'unsupported' };

export interface Sending {
  stage: ProofStage | 'sending';
  error?: string;
}

/**
 * Messages to the page embedding this form (embed.js). They carry nothing about
 * the person or their answers: no receipt id, no height that grows with what
 * they typed. `busy` asks embed.js to confirm before closing mid-send.
 */
export type HostMessage =
  | { type: 'mitome:ready'; slug: string }
  | { type: 'mitome:started'; slug: string }
  | { type: 'mitome:submitted'; slug: string }
  | { type: 'mitome:recorded'; slug: string }
  | { type: 'mitome:busy'; slug: string; busy: boolean }
  | { type: 'mitome:redirect'; slug: string; url: string };

export function postToHost(msg: HostMessage) {
  if (window.parent !== window) window.parent.postMessage(msg, '*');
}

const supportsAnswering = () => typeof WebAssembly === 'object' && typeof Worker === 'function' && typeof indexedDB === 'object';

function initialBlocker(form: PublicForm): Blocker | null {
  const now = Date.now() / 1000;
  const s = form.document.settings;
  if (form.status === 'closed') return { kind: 'closed' };
  if (form.status !== 'live') return { kind: 'paused' };
  if (s.opensAt && now < s.opensAt) return { kind: 'not_open', opensAt: s.opensAt };
  if (s.closesAt && now >= s.closesAt) return { kind: 'closed' };
  if (form.limitReached) return { kind: 'full' };
  if (!supportsAnswering()) return { kind: 'unsupported' };
  return null;
}

function hiddenValues(doc: FormDocument, search: string) {
  const params = new URLSearchParams(search);
  const byId: Record<string, string> = {};
  const byName: Record<string, string> = {};
  for (const h of doc.hiddenFields) {
    const v = params.get(h.name);
    if (v !== null) {
      byId[h.id] = v.slice(0, 500);
      byName[h.name] = v.slice(0, 500);
    }
  }
  return { byId, byName };
}

/**
 * `wakeOnStart`: wait for the person's first interaction before loading
 * Midnight and proving (embeds: a visitor scrolling past an inline form
 * shouldn't download keys or spend their battery).
 */
export function useRespondent(form: PublicForm, mode: Mode = 'live', { wakeOnStart = false }: { wakeOnStart?: boolean } = {}) {
  const doc = form.document;
  const live = mode === 'live';
  const firstScreen = (): Screen => (doc.welcome?.enabled ? { kind: 'welcome' } : doc.blocks[0] ? { kind: 'block', id: doc.blocks[0].id } : { kind: 'ending', id: doc.endings[0]!.id });

  const [screen, setScreen] = useState<Screen>(firstScreen);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [answers, setAnswers] = useState<Answers>({});
  const [other, setOtherTexts] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Record<string, File | undefined>>({});
  const [variables, setVariables] = useState(() => initialVariables(doc));
  const [history, setHistory] = useState<{ id: string; variables: Record<string, number> }[]>([]);
  const [problem, setProblem] = useState<string | undefined>();
  const [blocker, setBlocker] = useState<Blocker | null>(() => (live ? initialBlocker(form) : null));
  const blockerRef = useRef(blocker);
  blockerRef.current = blocker;
  const startedAt = useRef<number | null>(null);
  const wake = useRef<(() => void) | null>(null);
  const hidden = useMemo(() => hiddenValues(doc, location.search), [doc]);

  // --- Midnight engine (lazy) ------------------------------------------------
  const engineRef = useRef<Promise<Engine> | null>(null);
  const [engineError, setEngineError] = useState<string | undefined>();
  const getEngine = useCallback(() => {
    engineRef.current ??= import('./engine')
      .then((m) => m.openEngine(form))
      .then((engine) => (setEngineError(undefined), engine))
      .catch((err: unknown) => {
        engineRef.current = null;
        if (String((err as Error)?.message).includes('NO_STORAGE')) setBlocker({ kind: 'unsupported' });
        else setEngineError("Couldn't load what this form needs. Check your connection and try again.");
        throw err;
      });
    return engineRef.current;
  }, [form]);

  const follow = useRef<AbortController | null>(null);
  useEffect(() => () => follow.current?.abort(), []);

  // --- Checks ----------------------------------------------------------------
  const [passed, setPassed] = useState<Set<CheckKind>>(new Set());
  // The latest passed set, for callbacks made long ago (a passport scan finishing).
  const passedRef = useRef<Set<CheckKind>>(new Set());
  const addPassed = useCallback((kinds: CheckKind[]) => {
    const next = new Set([...passedRef.current, ...kinds]);
    passedRef.current = next;
    setPassed(next);
    return next;
  }, []);
  const sessionRef = useRef<Promise<SessionInfo> | null>(null);
  const passRef = useRef<WirePass | null>(null);
  const passRun = useRef<Promise<WirePass | null> | null>(null);
  const [passError, setPassError] = useState<string | undefined>();

  const ensureSession = useCallback(() => {
    sessionRef.current ??= getEngine()
      .then((e) => checker.start(form.slug, e.subject))
      .then((s) => {
        addPassed(s.passed);
        return s;
      })
      .catch((err: unknown) => {
        sessionRef.current = null;
        throw err;
      });
    return sessionRef.current;
  }, [form.slug, getEngine, addPassed]);

  // --- Proof -----------------------------------------------------------------
  const [proofStage, setProofStage] = useState<ProofStage>('loading');
  const proofRun = useRef<Promise<Prepared> | null>(null);

  const refuse = useCallback((err: unknown): boolean => {
    if (!(err instanceof Error) || err.name !== 'RefusedError') return false;
    const reason = (err as Error & { reason: string }).reason;
    if (reason === 'answered') setBlocker({ kind: 'answered' });
    else if (reason === 'paused') setBlocker({ kind: 'paused' });
    else if (reason === 'closed') setBlocker({ kind: 'closed' });
    else if (reason === 'not_open') setBlocker({ kind: 'not_open', opensAt: doc.settings.opensAt ?? Date.now() / 1000 });
    else if (reason === 'bad_pass') {
      // The pass no longer fits (the form changed its checks): verify again.
      passRef.current = null;
      passRun.current = null;
      sessionRef.current = null;
      passedRef.current = new Set();
      setPassed(new Set());
      setPassError(err.message);
    }
    return true;
  }, [doc.settings.opensAt]);

  const startProof = useCallback(
    (pass: WirePass | undefined) => {
      const run = getEngine().then((e) => e.prepare(pass, (s) => setProofStage(s)));
      proofRun.current = run;
      run.then(
        () => proofRun.current === run && setProofStage('ready'),
        (err: unknown) => {
          if (proofRun.current !== run) return;
          proofRun.current = null;
          setProofStage('loading');
          refuse(err);
        },
      );
      return run;
    },
    [getEngine, refuse],
  );

  /**
   * The pass, then the proof, once every check has passed. One shared run:
   * a verification step finishing and Submit both wait on the same promise, so
   * the pass is fetched and the proof started once.
   */
  const obtainPass = useCallback(() => {
    passRun.current ??= (async () => {
      const session = await ensureSession();
      const { pass } = await checker.pass(session.sessionId);
      const engine = await getEngine();
      // The same person answering from another browser shows up here, before any proving.
      if (await engine.hasAnswered(pass).catch(() => false)) {
        setBlocker({ kind: 'answered' });
        return null;
      }
      passRef.current = pass;
      void startProof(pass).catch(() => undefined);
      return pass;
    })().catch((err: unknown) => {
      passRun.current = null;
      setPassError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
      throw err;
    });
    return passRun.current;
  }, [ensureSession, getEngine, startProof]);

  /** Called by a verification step once the checker marked checks as passed. */
  const markPassed = useCallback(
    async (kinds: CheckKind[]) => {
      const now = addPassed(kinds);
      setPassError(undefined);
      if (!live || !form.checks.every((k) => now.has(k))) return;
      await obtainPass().catch(() => undefined);
    },
    [addPassed, form.checks, live, obtainPass],
  );

  const retryPass = useCallback(() => {
    setPassError(undefined);
    void obtainPass().catch(() => undefined);
  }, [obtainPass]);

  /** Keeps following an answer sent earlier from this browser (and finishes it if its proof went stale). */
  const resume = useCallback(
    (sent: SentAnswer, status: ReceiptStatus) => {
      if (status !== 'rebuild') return;
      follow.current = new AbortController();
      const keep = { answerKey: { secretKey: sent.answerSecretKey, publicKey: sent.answerPublicKey }, pass: sent.pass, nullifier: sent.nullifier };
      void getEngine()
        .then((e) => e.follow(sent.receiptId, keep, () => undefined, follow.current!.signal))
        .catch(() => undefined);
    },
    [getEngine],
  );

  // On open: this browser's own answer first (sent, or saved but never
  // confirmed), even if the form has filled up since; then the engine and,
  // for forms without checks, the proof.
  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    void (async () => {
      const pending = await pendingFor(form.id);
      if (pending && !cancelled) {
        const done = await sendPending(form.slug, pending).catch(() => null);
        if (done && !cancelled) {
          setBlocker({ kind: 'answered', receiptId: done.receiptId });
          return resume(done.sent, done.status);
        }
      }
      const earlier = await answerForForm(form.id);
      if (earlier) {
        const r = await publicApi<{ receipt: Receipt }>(`/api/public/receipts/${earlier.receiptId}`).catch(() => null);
        if (!cancelled && r?.receipt.status !== 'rejected') {
          setBlocker({ kind: 'answered', receiptId: earlier.receiptId });
          if (r) resume(earlier, r.receipt.status);
          return;
        }
      }
      if (cancelled || initialBlocker(form)) return;
      postToHost({ type: 'mitome:ready', slug: form.slug });
      const warm = () => {
        if (cancelled) return;
        if (!form.needsPass) void startProof(undefined).catch(() => undefined);
        else void getEngine().catch(() => undefined);
      };
      if (wakeOnStart && startedAt.current === null) wake.current = warm;
      // Let the first screen paint before Midnight's libraries start loading.
      else (window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 200)))(warm);
    })();
    return () => {
      cancelled = true;
    };
  }, [form, getEngine, live, startProof, wakeOnStart, resume]);

  // --- Navigation ------------------------------------------------------------
  const logicState = { answers, hidden: hidden.byId, variables };
  const current = screen.kind === 'block' ? doc.blocks.find((b) => b.id === screen.id) : undefined;
  const upcoming = current ? nextStep(doc, current.id, logicState) : undefined;
  const isLast = upcoming?.ended ?? false;

  const path = useMemo(() => pathFor(doc, { answers, hidden: hidden.byId }), [doc, answers, hidden.byId]);
  const progress = screen.kind === 'ending' ? 1 : current ? Math.max(0, path.indexOf(current.id)) / Math.max(1, path.length) : 0;

  const numbers = useMemo(() => {
    const map = new Map<string, number>();
    let n = 0;
    for (const b of doc.blocks) if (b.type !== 'statement') map.set(b.id, ++n);
    return map;
  }, [doc.blocks]);

  /** The person's first interaction: start the clock, tell the host page, wake the engine. */
  const begin = () => {
    if (startedAt.current !== null) return;
    startedAt.current = Date.now();
    postToHost({ type: 'mitome:started', slug: form.slug });
    wake.current?.();
    wake.current = null;
  };

  const start = () => {
    begin();
    setDirection(1);
    setScreen(doc.blocks[0] ? { kind: 'block', id: doc.blocks[0].id } : { kind: 'ending', id: doc.endings[0]!.id });
  };

  const goTo = (id: string) => {
    setDirection(1);
    setScreen({ kind: 'block', id });
  };

  const back = () => {
    const prev = history.at(-1);
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setVariables(prev.variables);
    setProblem(undefined);
    setDirection(-1);
    setScreen({ kind: 'block', id: prev.id });
  };

  const setAnswer = (id: string, value: AnswerValue | undefined) => {
    begin();
    setProblem(undefined);
    setAnswers((a) => {
      const next = { ...a };
      if (value === undefined) delete next[id];
      else next[id] = value;
      return next;
    });
  };
  const setOther = (id: string, text: string) => {
    setProblem(undefined);
    setOtherTexts((o) => ({ ...o, [id]: text }));
  };
  const setFile = (id: string, file: File | undefined) => {
    setProblem(undefined);
    setFiles((f) => ({ ...f, [id]: file }));
    setAnswers((a) => {
      const next = { ...a };
      if (file) next[id] = { name: file.name, size: file.size, type: file.type, ref: '' };
      else delete next[id];
      return next;
    });
  };

  // --- Save and come back ------------------------------------------------------
  // Typed answers are kept in this browser while someone works through the form, so closing the tab
  // loses nothing. Files aren't kept (they'd need choosing again). Cleared once the entry is sent.
  const [resumable, setResumable] = useState<Progress | null>(null);
  useEffect(() => {
    if (!live) return;
    void progressFor(form.id).then((p) => {
      if (p && p.version === form.version && Object.keys(p.answers).length > 0) setResumable(p);
    });
  }, [live, form.id, form.version]);
  useEffect(() => {
    if (!live || startedAt.current === null || receiptRef.current) return;
    const keep = Object.fromEntries(Object.entries(answers).filter(([id]) => !files[id]));
    if (Object.keys(keep).length === 0) return;
    const t = setTimeout(() => {
      void saveProgress({
        formId: form.id,
        version: form.version,
        answers: keep,
        other,
        screenId: screen.kind === 'block' ? screen.id : undefined,
        path: history.map((h) => h.id),
        savedAt: Date.now(),
      });
    }, 500);
    return () => clearTimeout(t);
  }, [live, answers, other, files, screen, history, form.id, form.version]);
  const continueProgress = () => {
    const p = resumable;
    if (!p) return;
    begin();
    setAnswers(p.answers as Answers);
    setOtherTexts(p.other);
    setHistory(p.path.map((id) => ({ id, variables: initialVariables(doc) })));
    setResumable(null);
    setDirection(1);
    const at = p.screenId && doc.blocks.some((b) => b.id === p.screenId) ? p.screenId : doc.blocks[0]?.id;
    setScreen(at ? { kind: 'block', id: at } : { kind: 'ending', id: doc.endings[0]!.id });
  };
  const startAfresh = () => {
    void clearProgress(form.id);
    setResumable(null);
    start();
  };

  // --- Submit ----------------------------------------------------------------
  const [sending, setSending] = useState<Sending | null>(null);
  const [receipt, setReceipt] = useState<{ id: string; status: ReceiptStatus | 'stuck' } | null>(null);
  const receiptRef = useRef(receipt);
  receiptRef.current = receipt;
  const submitting = useRef(false);

  const payloadFor = (endingId: string, visited: string[]): Omit<AnswerPayload, 'version'> => {
    const onPath = new Set(visited);
    const kept: AnswerPayload['answers'] = {};
    for (const [id, v] of Object.entries(answers)) if (onPath.has(id) && v !== undefined && !files[id]) kept[id] = v;
    const otherKept: Record<string, string> = {};
    for (const [id, t] of Object.entries(other)) if (onPath.has(id) && t.trim()) otherKept[id] = t.trim();
    const varsByName: Record<string, number> = {};
    for (const v of doc.variables) varsByName[v.name] = variables[v.id] ?? v.initial;
    return {
      answers: kept,
      hidden: hidden.byName,
      variables: varsByName,
      other: otherKept,
      ending: endingId,
      seconds: startedAt.current ? Math.round((Date.now() - startedAt.current) / 1000) : undefined,
      formVersion: form.version,
    };
  };

  const submit = async (endingId: string, visited: string[]) => {
    if (!live) {
      setDirection(1);
      setScreen({ kind: 'ending', id: endingId });
      return;
    }
    // One submit at a time: Enter, an auto-advance and a tap can all land together.
    if (submitting.current) return;
    submitting.current = true;
    const fail = (next: Sending | null) => {
      submitting.current = false;
      setSending(next);
      postToHost({ type: 'mitome:busy', slug: form.slug, busy: false });
    };
    // Logic can skip a check's block; every check still has to pass first.
    if (form.needsPass && !passRef.current) {
      const missing = doc.blocks.find((b) => b.type === 'verification' && !passedRef.current.has(b.check.kind));
      if (missing) {
        submitting.current = false;
        setHistory((h) => [...h, ...(current ? [{ id: current.id, variables }] : [])]);
        goTo(missing.id);
        setProblem('Verify this to send your answer');
        return;
      }
      setSending({ stage: 'loading' });
      let message = 'Your verification needs a moment. Try again.';
      const pass = await obtainPass().catch((err: unknown) => ((message = err instanceof Error ? err.message : message), null));
      if (!pass) return fail(blockerRef.current ? null : { stage: 'loading', error: message });
    }
    postToHost({ type: 'mitome:busy', slug: form.slug, busy: true });
    setSending({ stage: proofStage === 'ready' ? 'sending' : proofStage });
    try {
      const { PROOF_FRESH_MS } = await import('./engine');
      let prepared = await (proofRun.current ?? startProof(passRef.current ?? undefined));
      if (Date.now() - prepared.provedAt > PROOF_FRESH_MS) prepared = await startProof(passRef.current ?? undefined);
      setSending({ stage: 'sending' });
      const engine = await getEngine();
      const onPathFiles = new Map<string, File>();
      for (const id of visited) if (files[id]) onPathFiles.set(id, files[id]!);
      const result = await engine.send(prepared, payloadFor(endingId, visited), onPathFiles);
      setReceipt({ id: result.receiptId, status: result.status });
      void clearProgress(form.id);
      setSending(null);
      setDirection(1);
      setScreen({ kind: 'ending', id: endingId });
      postToHost({ type: 'mitome:submitted', slug: form.slug });
      follow.current?.abort();
      follow.current = new AbortController();
      const keep = { answerKey: prepared.answerKey, pass: prepared.pass, nullifier: prepared.nullifier.toString() };
      void engine
        .follow(result.receiptId, keep, (status) => {
          setReceipt({ id: result.receiptId, status });
          if (status === 'recorded') postToHost({ type: 'mitome:recorded', slug: form.slug });
          if (status === 'recorded' || status === 'rejected' || status === 'stuck') postToHost({ type: 'mitome:busy', slug: form.slug, busy: false });
        }, follow.current.signal)
        .catch(() => undefined);
    } catch (err) {
      if (refuse(err)) return fail(null);
      if (err instanceof ApiError && err.status === 409) return (fail(null), setBlocker({ kind: 'answered' }));
      if (err instanceof ApiError && err.status === 410) return (fail(null), setBlocker(form.limitReached || err.message.includes('limit') ? { kind: 'full' } : { kind: 'closed' }));
      fail({ stage: 'sending', error: err instanceof Error ? err.message : 'Something went wrong. Try again.' });
    }
  };

  /** OK / Enter on the current block: check the answer, then go on (or submit). */
  const next = () => {
    if (!current || !upcoming || submitting.current) return;
    const p = problemWith(current, answers[current.id], other[current.id], doc.settings.strings.required, files[current.id]);
    if (p) return setProblem(p);
    if (current.type === 'verification' && live && !passedRef.current.has(current.check.kind)) return setProblem('Verify to continue');
    begin();
    setProblem(undefined);
    if (upcoming.ended) {
      setVariables(upcoming.variables);
      return void submit(upcoming.next, [...history.map((h) => h.id), current.id]);
    }
    setHistory((h) => [...h, { id: current.id, variables }]);
    setVariables(upcoming.variables);
    setDirection(1);
    setScreen({ kind: 'block', id: upcoming.next });
  };

  /** Single-page layout: check every block on the path, then submit. */
  const submitAll = () => {
    if (submitting.current) return;
    for (const id of path) {
      const b = doc.blocks.find((x) => x.id === id)!;
      const p = problemWith(b, answers[id], other[id], doc.settings.strings.required, files[id]);
      if (p || (b.type === 'verification' && live && !passedRef.current.has(b.check.kind))) {
        setProblem(p ?? 'Verify to continue');
        setScreen({ kind: 'block', id });
        document.getElementById(`block-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
    }
    begin();
    let vars = initialVariables(doc);
    let last = path.at(-1);
    let ending = doc.endings[0]!.id;
    for (const id of path) {
      const step = nextStep(doc, id, { answers, hidden: hidden.byId, variables: vars });
      vars = step.variables;
      last = id;
      if (step.ended) ending = step.next;
    }
    setVariables(vars);
    void submit(ending, last ? path : []);
  };

  return {
    form,
    doc,
    mode,
    screen,
    direction,
    current,
    isLast,
    progress,
    numbers,
    path,
    answers,
    other,
    files,
    problem,
    blocker,
    canGoBack: doc.settings.allowBack && history.length > 0 && !sending,
    busy: !!sending,
    start,
    next,
    back,
    goTo,
    submitAll,
    setAnswer,
    setOther,
    setFile,
    setProblem,
    checks: { passed, markPassed, ensureSession, passError, retryPass, needsEngine: getEngine },
    proofStage,
    // `sending` keeps the step Submit was pressed at. While the proof is still being made the overlay
    // follows it live instead, so a first visit (the prover loading, then proving) is seen to move.
    sending: sending && !sending.error && sending.stage !== 'sending' ? { ...sending, stage: proofStage } : sending,
    retrySend: () => {
      submitting.current = false;
      setSending(null);
    },
    receipt,
    /** Answers saved in this browser from an earlier visit, and what to do with them. */
    resumable,
    continueProgress,
    startAfresh,
    engineError,
    /** Tries loading the engine again after a network failure. */
    retryEngine: () => {
      setEngineError(undefined);
      getEngine().catch(() => undefined);
    },
  };
}

export type Respondent = ReturnType<typeof useRespondent>;
