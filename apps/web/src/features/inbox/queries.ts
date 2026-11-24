// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// The claims inbox and announcements: what the team sees and posts.
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { fromBase64Url, fromHex, openClaim, type ClaimNote, type VaultContents } from '@mitome/crypto';
import { api, publicApi } from '@/lib/api';
import { workspaceSigningKey } from '@/features/keys/setup';

export interface ClaimRow {
  id: string;
  formId: string;
  formTitle: string;
  formSlug: string;
  contractAddress: string | null;
  receiptId: string;
  nullifier: string;
  answerKey: string;
  box: string;
  createdAt: string;
  handledAt: string | null;
}
export type OpenedClaim = ClaimRow & { note: ClaimNote | null };

export const claimsQuery = queryOptions({
  queryKey: ['claims'],
  queryFn: async () => (await api<{ claims: ClaimRow[] }>('/api/claims')).claims,
  staleTime: 15_000,
});

/** Opens a claim with this member's answer key; null if it was sealed before their key was added. */
export function openClaimRow(c: ClaimRow, keys: VaultContents): OpenedClaim {
  if (!c.contractAddress) return { ...c, note: null };
  try {
    return { ...c, note: openClaim(fromBase64Url(c.box), { formAddress: fromHex(c.contractAddress), answerPublicKey: fromHex(c.answerKey), secretKey: keys.boxSecretKey }) };
  } catch {
    return { ...c, note: null };
  }
}

export function useMarkHandled() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, handled }: { id: string; handled: boolean }) => api<{ id: string; handledAt: string | null }>(`/api/claims/${id}`, { method: 'PATCH', body: { handled } }),
    // Optimistic: the row moves at once, and back if the server says no.
    onMutate: async ({ id, handled }) => {
      await queryClient.cancelQueries({ queryKey: claimsQuery.queryKey });
      const before = queryClient.getQueryData(claimsQuery.queryKey);
      queryClient.setQueryData(claimsQuery.queryKey, (rows) => rows?.map((r) => (r.id === id ? { ...r, handledAt: handled ? new Date().toISOString() : null } : r)));
      return { before };
    },
    onError: (_e, _v, ctx) => queryClient.setQueryData(claimsQuery.queryKey, ctx?.before),
    onSettled: () => queryClient.invalidateQueries({ queryKey: claimsQuery.queryKey }),
  });
}

// --- Announcements ----------------------------------------------------------------

export interface Announcement {
  id: string;
  body: string;
  postedAt: string;
  signature: { announcement: { x: string; y: string }; response: string };
}
/** Longest announcement (the API enforces the same). */
export const ANNOUNCEMENT_MAX_CHARS = 600;

export const announcementsQuery = (formId: string) =>
  queryOptions({
    queryKey: ['forms', 'detail', formId, 'announcements'],
    queryFn: async () => (await api<{ announcements: Announcement[] }>(`/api/forms/${formId}/announcements`)).announcements,
  });

export const publicAnnouncementsQuery = (slug: string) =>
  queryOptions({
    queryKey: ['public', 'announcements', slug],
    queryFn: async () => (await publicApi<{ announcements: Announcement[] }>(`/api/public/forms/${slug}/announcements`)).announcements,
    staleTime: 30_000,
  });

/** Signs an update with the workspace owner key in this browser, then posts it. */
export function usePostAnnouncement(form: { id: string; contractAddress: string }, workspaceId: string, keys: VaultContents) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: string) => {
      const { announcementDigest, signAnnouncement } = await import('@mitome/contract/signing');
      const text = body.trim();
      const postedAt = Date.now();
      const instance = fromHex(form.contractAddress);
      const sig = signAnnouncement(await workspaceSigningKey(workspaceId, keys), instance, announcementDigest(instance, postedAt, text));
      const signature = { announcement: { x: sig.announcement.x.toString(), y: sig.announcement.y.toString() }, response: sig.response.toString() };
      return api<{ announcement: Announcement }>(`/api/forms/${form.id}/announcements`, { body: { body: text, postedAt, signature } });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: announcementsQuery(form.id).queryKey }),
  });
}

export function useDeleteAnnouncement(formId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/forms/${formId}/announcements/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: announcementsQuery(formId).queryKey }),
  });
}
