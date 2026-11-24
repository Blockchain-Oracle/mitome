import { useState, type FormEvent } from 'react';
import { useRouteContext } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckIcon, KeyRoundIcon, MailIcon, ShieldCheckIcon, UserMinusIcon, XIcon } from 'lucide-react';
import { fromBase64Url } from '@mitome/crypto';
import { Avatar, AvatarFallback } from '@mitome/ui/components/avatar';
import { Button } from '@mitome/ui/components/button';
import { Input } from '@mitome/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@mitome/ui/components/select';
import { Spinner } from '@mitome/ui/components/spinner';
import { cn } from '@mitome/ui/lib/utils';
import { api } from '@/lib/api';
import { openKeepWorkspace } from './keep-workspace';
import { workspaceKeysQuery } from './queries';
import { authClient } from '@/lib/auth-client';
import { formsQuery } from '@/features/forms/queries';
import { runOwnerAction } from '@/features/forms/owner-actions';

const invitationsQuery = {
  queryKey: ['workspace', 'invitations'] as const,
  queryFn: async () => {
    const { data, error } = await authClient.organization.listInvitations();
    if (error) throw new Error(error.message);
    return (data ?? []).filter((i) => i.status === 'pending');
  },
};

interface FormKeys {
  id: string;
  title: string;
  contractAddress: string;
  answerKeys: string[]; // base64url, from the chain
}

const initials = (name: string, email: string) => (name || email).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join('');

/**
 * The team. Each member's own key is one of every form's answer keys on
 * Midnight; a form can hold 8. New forms start with the publisher's key, so
 * "Update access" adds the rest (and removes people who left), one signed
 * owner action per change.
 */
export function TeamSection() {
  const { me, keys } = useRouteContext({ from: '/_app' });
  const queryClient = useQueryClient();
  const team = useQuery(workspaceKeysQuery);
  const invitations = useQuery({ ...invitationsQuery, enabled: me.workspace?.role !== 'member' });
  const forms = useQuery(formsQuery());
  const live = (forms.data ?? []).filter((f) => f.contractAddress);

  // Which keys each live form holds on chain.
  const formKeys = useQuery({
    queryKey: ['workspace', 'form-keys', live.map((f) => f.id).join(',')],
    queryFn: async (): Promise<FormKeys[]> =>
      Promise.all(
        live.map(async (f) => {
          const { chain } = await api<{ chain: { answerKeys: string[] } | null }>(`/api/forms/${f.id}/chain`);
          return { id: f.id, title: f.title, contractAddress: f.contractAddress!, answerKeys: chain?.answerKeys ?? [] };
        }),
      ),
    enabled: live.length > 0,
  });

  const members = team.data?.members ?? [];
  const memberKeys = new Set(members.flatMap((m) => (m.boxPublicKey ? [m.boxPublicKey] : [])));
  const changes = (formKeys.data ?? []).flatMap((f) => [
    ...[...memberKeys].filter((k) => !f.answerKeys.includes(k)).map((k) => ({ form: f, action: 'addAnswerKey' as const, key: k })),
    // Keys of people who left. A form always keeps at least one key.
    ...f.answerKeys.filter((k) => !memberKeys.has(k) && f.answerKeys.length > 1).map((k) => ({ form: f, action: 'removeAnswerKey' as const, key: k })),
  ]);
  const canManage = me.workspace?.role === 'owner' || me.workspace?.role === 'admin';

  // --- Invite --------------------------------------------------------------------
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'member' | 'admin'>('member');
  const [error, setError] = useState<string | undefined>();
  const invite = useMutation({
    mutationFn: async () => {
      const { error: e } = await authClient.organization.inviteMember({ email: email.trim(), role });
      if (e) throw new Error(e.message);
    },
    onSuccess: () => {
      setEmail('');
      setError(undefined);
      void queryClient.invalidateQueries({ queryKey: invitationsQuery.queryKey });
    },
    onError: (e: Error) => setError(e.message),
  });
  const cancel = useMutation({
    mutationFn: async (invitationId: string) => {
      const { error: e } = await authClient.organization.cancelInvitation({ invitationId });
      if (e) throw new Error(e.message);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: invitationsQuery.queryKey }),
  });
  const remove = useMutation({
    mutationFn: async (memberIdOrEmail: string) => {
      const { error: e } = await authClient.organization.removeMember({ memberIdOrEmail });
      if (e) throw new Error(e.message);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: workspaceKeysQuery.queryKey }),
    onError: (e: Error) => setError(e.message),
  });

  // --- Update access on chain ------------------------------------------------------
  const [progress, setProgress] = useState<{ done: number; total: number; current?: string; failed: string[] } | null>(null);
  const sync = async () => {
    if (!me.workspace) return;
    const todo = changes;
    setProgress({ done: 0, total: todo.length, failed: [] });
    for (const [i, c] of todo.entries()) {
      const who = members.find((m) => m.boxPublicKey === c.key);
      setProgress((p) => p && { ...p, current: `${c.action === 'addAnswerKey' ? 'Adding' : 'Removing'} ${who?.name || who?.email || 'a former member'} on “${c.form.title}”` });
      try {
        const result = await runOwnerAction({ id: c.form.id, contractAddress: c.form.contractAddress }, me.workspace.id, keys, { action: c.action, key: fromBase64Url(c.key) });
        if (result.status !== 'done') throw new Error(result.error ?? 'Still running');
      } catch {
        setProgress((p) => p && { ...p, failed: [...p.failed, c.form.title] });
      }
      setProgress((p) => p && { ...p, done: i + 1 });
    }
    setProgress((p) => p && { ...p, current: undefined });
    void queryClient.invalidateQueries({ queryKey: ['workspace', 'form-keys'] });
  };

  if (team.isPending) return <Spinner />;

  return (
    <div className="max-w-2xl space-y-5">
      <ul className="divide-y rounded-xl border">
        {members.map((m) => {
          const missing = (formKeys.data ?? []).filter((f) => m.boxPublicKey && !f.answerKeys.includes(m.boxPublicKey)).length;
          return (
            <li key={m.userId} className="flex items-center gap-3 p-3">
              <Avatar className="size-8">
                <AvatarFallback className="text-xs">{initials(m.name, m.email)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {m.name || m.email} {m.userId === me.user.id && <span className="font-normal text-muted-foreground">(you)</span>}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {m.email} · {m.role}
                </p>
              </div>
              <span className={cn('flex items-center gap-1 text-xs', !m.boxPublicKey ? 'text-muted-foreground' : missing ? 'text-warning' : 'text-verified')}>
                {!m.boxPublicKey ? (
                  <>
                    <KeyRoundIcon className="size-3.5" />
                    Setting up keys
                  </>
                ) : missing ? (
                  `Can’t read ${missing} form${missing === 1 ? '' : 's'} yet`
                ) : (
                  <>
                    <ShieldCheckIcon className="size-3.5" />
                    Can read every form
                  </>
                )}
              </span>
              {canManage && m.userId !== me.user.id && !m.role.includes('owner') && (
                <Button variant="ghost" size="icon-sm" aria-label={`Remove ${m.email}`} onClick={() => remove.mutate(m.email)}>
                  <UserMinusIcon />
                </Button>
              )}
            </li>
          );
        })}
        {invitations.data?.map((i) => (
          <li key={i.id} className="flex items-center gap-3 p-3">
            <span className="flex size-8 items-center justify-center rounded-full border border-dashed text-muted-foreground">
              <MailIcon className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{i.email}</p>
              <p className="text-xs text-muted-foreground">Invited · {i.role} · expires {new Date(i.expiresAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</p>
            </div>
            <Button variant="ghost" size="icon-sm" aria-label={`Cancel invitation to ${i.email}`} onClick={() => cancel.mutate(i.id)}>
              <XIcon />
            </Button>
          </li>
        ))}
      </ul>

      {canManage && me.user.isGuest ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/60 p-4 text-sm">
          <p className="text-muted-foreground">Keep this workspace with a passkey or email to invite teammates.</p>
          <Button size="sm" variant="outline" onClick={openKeepWorkspace}>
            Keep this workspace
          </Button>
        </div>
      ) : canManage && (
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            invite.mutate();
          }}
        >
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@example.com" aria-label="Email to invite" className="flex-1" />
          <Select value={role} onValueChange={(v) => setRole(v as 'member' | 'admin')}>
            <SelectTrigger className="sm:w-32" aria-label="Role">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="member">Member</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
            </SelectContent>
          </Select>
          <Button type="submit" disabled={!email.trim() || invite.isPending}>
            {invite.isPending ? <Spinner /> : <MailIcon />}
            Invite
          </Button>
        </form>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}

      {canManage && changes.length > 0 && !progress?.current && (
        <div className="flex items-center justify-between gap-4 rounded-xl border border-warning/30 bg-warning/5 p-4 text-sm">
          <p>
            {changes.length} change{changes.length === 1 ? '' : 's'} on Midnight so everyone on the team, and only them, can read every form’s answers.
          </p>
          <Button size="sm" onClick={() => void sync()}>
            Update access
          </Button>
        </div>
      )}
      {progress && (
        <div className="space-y-2 rounded-xl border p-4 text-sm">
          <p className="flex items-center gap-2 font-medium">
            {progress.current ? <Spinner className="size-4" /> : <CheckIcon className="size-4 text-foreground" />}
            {progress.current ? `Updating access (${progress.done} of ${progress.total})` : `Access updated (${progress.total - progress.failed.length} of ${progress.total})`}
          </p>
          {progress.current && <p className="text-muted-foreground">{progress.current}. Each change is signed here and recorded on Midnight; about 20 seconds each.</p>}
          {progress.failed.length > 0 && <p className="text-destructive">Couldn’t update: {progress.failed.join(', ')}. Try again.</p>}
        </div>
      )}
    </div>
  );
}
