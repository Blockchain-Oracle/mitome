// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import type { FormDocument } from '@mitome/form-schema';
import { api, type FormDetail, type FormSummary } from '@/lib/api';

/** Which forms a list shows: in use, archived (offline, kept), or in the trash (gone after 30 days). */
export type FormsView = 'active' | 'archived' | 'trash';

export const formKeys = {
  all: ['forms'] as const,
  list: (view: FormsView = 'active') => ['forms', 'list', { view }] as const,
  detail: (id: string) => ['forms', 'detail', id] as const,
};

export type NetworkStatus = { network: string; status: 'starting' | 'ready' | 'unfunded' | 'error' };

/** The networks this server publishes to (the first is its default) and whether each is ready. */
export const midnightStatus = queryOptions({
  queryKey: ['midnight-status'],
  queryFn: () => api<{ midnight: { networks: NetworkStatus[] } }>('/api/status'),
  staleTime: 30_000,
});

export const formsQuery = (view: FormsView = 'active') =>
  queryOptions({
    queryKey: formKeys.list(view),
    queryFn: () => api<{ forms: FormSummary[] }>(`/api/forms?archived=${view === 'archived' ? 1 : 0}&trash=${view === 'trash' ? 1 : 0}`).then((r) => r.forms),
  });

export const formQuery = (id: string) =>
  queryOptions({
    queryKey: formKeys.detail(id),
    queryFn: () => api<{ form: FormDetail }>(`/api/forms/${id}`).then((r) => r.form),
  });

export function useCreateForm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (document: FormDocument) => api<{ form: FormDetail }>('/api/forms', { body: { document } }).then((r) => r.form),
    onSuccess: (form) => {
      queryClient.setQueryData(formKeys.detail(form.id), form);
      void queryClient.invalidateQueries({ queryKey: formKeys.list() });
    },
  });
}

export function useDuplicateForm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ form: FormSummary }>(`/api/forms/${id}/duplicate`, { method: 'POST' }).then((r) => r.form),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: formKeys.list() }),
  });
}

/** Archive or restore; the row leaves the list at once and comes back if the request fails. */
export function useArchiveForm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, archive }: { id: string; archive: boolean }) => api(`/api/forms/${id}/${archive ? 'archive' : 'unarchive'}`, { method: 'POST' }),
    onMutate: async ({ id, archive }) => {
      const key = formKeys.list(archive ? 'active' : 'archived');
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<FormSummary[]>(key);
      queryClient.setQueryData<FormSummary[]>(key, (forms) => forms?.filter((f) => f.id !== id));
      return { key, previous };
    },
    onError: (_err, _vars, context) => context && queryClient.setQueryData(context.key, context.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: formKeys.all }),
  });
}

/**
 * The trash: move a form there (its link stops working), take it back out, or delete it for good. Each one
 * leaves the list at once and comes back if the request fails.
 */
export function useTrashForm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'trash' | 'restore' | 'delete'; from: FormsView }) =>
      action === 'delete' ? api(`/api/forms/${id}`, { method: 'DELETE' }) : api(`/api/forms/${id}/${action}`, { method: 'POST' }),
    onMutate: async ({ id, from }) => {
      const key = formKeys.list(from);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<FormSummary[]>(key);
      queryClient.setQueryData<FormSummary[]>(key, (forms) => forms?.filter((f) => f.id !== id));
      return { key, previous };
    },
    onError: (_err, _vars, context) => context && queryClient.setQueryData(context.key, context.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: formKeys.all }),
  });
}
