// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import type { FormDocument } from '@mitome/form-schema';
import { api, type FormDetail, type FormSummary } from '@/lib/api';

export const formKeys = {
  all: ['forms'] as const,
  list: (archived: boolean) => ['forms', 'list', { archived }] as const,
  detail: (id: string) => ['forms', 'detail', id] as const,
};

export type NetworkStatus = { network: string; status: 'starting' | 'ready' | 'unfunded' | 'error' };

/** The networks this server publishes to (the first is its default) and whether each is ready. */
export const midnightStatus = queryOptions({
  queryKey: ['midnight-status'],
  queryFn: () => api<{ midnight: { networks: NetworkStatus[] } }>('/api/status'),
  staleTime: 30_000,
});

export const formsQuery = (archived = false) =>
  queryOptions({
    queryKey: formKeys.list(archived),
    queryFn: () => api<{ forms: FormSummary[] }>(`/api/forms?archived=${archived ? 1 : 0}`).then((r) => r.forms),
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
      void queryClient.invalidateQueries({ queryKey: formKeys.list(false) });
    },
  });
}

export function useDuplicateForm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ form: FormSummary }>(`/api/forms/${id}/duplicate`, { method: 'POST' }).then((r) => r.form),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: formKeys.list(false) }),
  });
}

/** Archive or restore; the row leaves the list at once and comes back if the request fails. */
export function useArchiveForm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, archive }: { id: string; archive: boolean }) => api(`/api/forms/${id}/${archive ? 'archive' : 'unarchive'}`, { method: 'POST' }),
    onMutate: async ({ id, archive }) => {
      const key = formKeys.list(!archive);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<FormSummary[]>(key);
      queryClient.setQueryData<FormSummary[]>(key, (forms) => forms?.filter((f) => f.id !== id));
      return { key, previous };
    },
    onError: (_err, _vars, context) => context && queryClient.setQueryData(context.key, context.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey: formKeys.all }),
  });
}
