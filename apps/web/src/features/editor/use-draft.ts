// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The document being edited, saved as the owner types. Changes apply at once;
// saving happens after a short pause, one request at a time, each naming the
// revision it builds on, so another tab's edits are never silently lost.
// Undo and redo step through the edits; quick edits in a row (typing a word,
// dragging a slider) count as one step.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { FormDocument } from '@mitome/form-schema';
import { api, ApiError, type FormDetail } from '@/lib/api';
import { formKeys } from '@/features/forms/queries';

export type SaveState = 'saved' | 'unsaved' | 'saving' | 'conflict' | 'offline';
const SAVE_AFTER_MS = 700;
/** Edits closer together than this are one undo step. */
const STEP_MS = 800;
/** Undo steps kept. */
const HISTORY = 100;

export function useDraft(form: FormDetail) {
  const queryClient = useQueryClient();
  const [doc, setDoc] = useState<FormDocument>(form.draft);
  const [state, setState] = useState<SaveState>('saved');
  const revision = useRef(form.revision);
  const latest = useRef(doc);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef<Promise<void> | null>(null);
  const past = useRef<FormDocument[]>([]);
  const future = useRef<FormDocument[]>([]);
  const lastEdit = useRef(0);
  const [steps, setSteps] = useState({ undo: 0, redo: 0 });
  const countSteps = () => setSteps({ undo: past.current.length, redo: future.current.length });

  const save = useCallback(async () => {
    if (inFlight.current) await inFlight.current;
    const body = latest.current;
    const run = (async () => {
      setState('saving');
      try {
        const res = await api<{ revision: number; updatedAt: string }>(`/api/forms/${form.id}`, { method: 'PATCH', body: { draft: body, revision: revision.current } });
        revision.current = res.revision;
        queryClient.setQueryData<FormDetail>(formKeys.detail(form.id), (f) => (f ? { ...f, draft: body, revision: res.revision, title: body.title, updatedAt: res.updatedAt } : f));
        setState(latest.current === body ? 'saved' : 'unsaved');
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          setState('conflict');
          return;
        }
        setState('offline');
      }
    })();
    inFlight.current = run;
    await run;
    inFlight.current = null;
  }, [form.id, queryClient]);

  const scheduleSave = useCallback(() => {
    setState('unsaved');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), SAVE_AFTER_MS);
  }, [save]);

  const update = useCallback(
    (change: (d: FormDocument) => FormDocument) => {
      const before = latest.current;
      const next = change(before);
      if (next === before) return;
      // A new undo step, unless this edit follows the last one closely (the same word being typed).
      const now = Date.now();
      if (now - lastEdit.current > STEP_MS || past.current.length === 0) past.current = [...past.current.slice(-(HISTORY - 1)), before];
      lastEdit.current = now;
      future.current = [];
      latest.current = next;
      setDoc(next);
      countSteps();
      scheduleSave();
    },
    [scheduleSave],
  );

  /** Steps back (or forward again); the result is saved like any edit. */
  const travel = useCallback(
    (direction: 'undo' | 'redo') => {
      const from = direction === 'undo' ? past : future;
      const to = direction === 'undo' ? future : past;
      const target = from.current.at(-1);
      if (!target) return;
      from.current = from.current.slice(0, -1);
      to.current = [...to.current, latest.current];
      lastEdit.current = 0;
      latest.current = target;
      setDoc(target);
      countSteps();
      scheduleSave();
    },
    [scheduleSave],
  );
  const undo = useCallback(() => travel('undo'), [travel]);
  const redo = useCallback(() => travel('redo'), [travel]);

  /** Take the other tab's version after a conflict. */
  const reload = useCallback(async () => {
    const fresh = await queryClient.fetchQuery({ queryKey: formKeys.detail(form.id), queryFn: () => api<{ form: FormDetail }>(`/api/forms/${form.id}`).then((r) => r.form), staleTime: 0 });
    revision.current = fresh.revision;
    latest.current = fresh.draft;
    setDoc(fresh.draft);
    // The other tab's version is a fresh start: no stepping back into ours.
    past.current = [];
    future.current = [];
    countSteps();
    setState('saved');
  }, [form.id, queryClient]);

  // Save before leaving, and warn if that isn't possible.
  useEffect(() => {
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (state === 'unsaved' || state === 'saving') {
        void save();
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [state, save]);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Saves now (before publishing) and resolves once the server has the latest draft. */
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (state !== 'saved') await save();
  }, [state, save]);

  return { doc, update, state, reload, flush, undo, redo, canUndo: steps.undo > 0, canRedo: steps.redo > 0 };
}
