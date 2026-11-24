// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// The daily email: what happened on your forms, only on days something did. Counts only, never answers.
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { CheckIcon, MailIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Spinner } from '@mitome/ui/components/spinner';
import { Switch } from '@mitome/ui/components/switch';
import { api, ApiError } from '@/lib/api';
import { meQuery } from './queries';

const settingsQuery = { queryKey: ['me', 'settings'] as const, queryFn: () => api<{ digest: boolean }>('/api/me/settings') };

export function EmailSection() {
  const queryClient = useQueryClient();
  const { data: me } = useSuspenseQuery(meQuery);
  const settings = useQuery(settingsQuery);
  const toggle = useMutation({
    mutationFn: (digest: boolean) => api<{ digest: boolean }>('/api/me/settings', { method: 'PATCH', body: { digest } }),
    onSuccess: (data) => queryClient.setQueryData(settingsQuery.queryKey, data),
  });
  const sample = useMutation({ mutationFn: () => api<{ sent: boolean; to: string }>('/api/me/digest', { method: 'POST' }) });
  const noEmail = !me || me.user.isGuest || me.user.email.endsWith('.invalid');
  const on = toggle.isPending ? toggle.variables : (settings.data?.digest ?? true);

  if (noEmail) return <p className="text-sm text-muted-foreground">Keep your workspace with an email address to get a daily summary of your forms.</p>;
  return (
    <div className="space-y-4">
      <label className="flex items-start justify-between gap-4 rounded-lg border p-3.5">
        <span className="flex gap-3">
          <MailIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span className="space-y-0.5">
            <span className="block text-sm font-medium">Daily summary</span>
            <span className="block text-[13px] text-muted-foreground">
              New answers, claims, draws and check-ins on your forms, at 08:00 UTC, only on days something happened. It counts answers; it never contains them.
            </span>
          </span>
        </span>
        <Switch checked={on} disabled={settings.isPending} onCheckedChange={(v) => toggle.mutate(v)} aria-label="Daily summary email" />
      </label>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Button variant="outline" size="sm" onClick={() => sample.mutate()} disabled={sample.isPending}>
          {sample.isPending ? <Spinner /> : <MailIcon />} Send me one now
        </Button>
        {sample.isSuccess ? (
          <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground" role="status">
            <CheckIcon className="size-3.5 text-success" /> Sent to {sample.data.to}
          </span>
        ) : sample.isError ? (
          <span className="text-[13px] text-destructive">{sample.error instanceof ApiError ? sample.error.message : 'Couldn’t send it'}</span>
        ) : (
          <span className="text-[13px] text-muted-foreground">The last day on your forms, to {me.user.email}.</span>
        )}
      </div>
    </div>
  );
}
