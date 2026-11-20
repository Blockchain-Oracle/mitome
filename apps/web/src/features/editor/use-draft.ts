// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The document being edited, saved as the owner types. Changes apply at once;
// saving happens after a short pause, one request at a time, each naming the
// revision it builds on, so another tab's edits are never silently lost.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { FormDocument } from '@mitome/form-schema';
import { api, ApiError, type FormDetail } from '@/lib/api';
import { formKeys } from '@/features/forms/queries';

export type SaveState = 'saved' | 'unsaved' | 'saving' | 'conflict' | 'offline';
const SAVE_AFTER_MS = 700;

export function useDraft(form: FormDetail) {
  const queryClient = useQueryClient();
  const [doc, setDoc] = useState<FormDocument>(form.draft);
  const [state, setState] = useState<SaveState>('saved');
  const revision = useRef(form.revision);
  const latest = useRef(doc);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef<Promise<void> | null>(null);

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

  const update = useCallback(
    (change: (d: FormDocument) => FormDocument) => {
      setDoc((d) => {
        const next = change(d);
        latest.current = next;
        return next;
      });
      setState('unsaved');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(), SAVE_AFTER_MS);
    },
    [save],
  );

  /** Take the other tab's version after a conflict. */
  const reload = useCallback(async () => {
    const fresh = await queryClient.fetchQuery({ queryKey: formKeys.detail(form.id), queryFn: () => api<{ form: FormDetail }>(`/api/forms/${form.id}`).then((r) => r.form), staleTime: 0 });
    revision.current = fresh.revision;
    latest.current = fresh.draft;
    setDoc(fresh.draft);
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

  return { doc, update, state, reload, flush };
}
