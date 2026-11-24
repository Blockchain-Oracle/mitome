// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// The workspace's name (owners and admins can change it) and every workspace you're in, to switch between.
import { useState } from 'react';
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { ArrowRightLeftIcon, CheckIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Input } from '@mitome/ui/components/input';
import { Spinner } from '@mitome/ui/components/spinner';
import { toast } from '@mitome/ui/components/sonner';
import { authClient } from '@/lib/auth-client';
import { meQuery } from './queries';
import { switchWorkspace } from './workspaces';

export function WorkspaceSection() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { data: me } = useSuspenseQuery(meQuery);
  const ws = me?.workspace;
  const [name, setName] = useState(ws?.name ?? '');
  const [saving, setSaving] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);
  if (!me || !ws) return null;
  const canRename = ws.role === 'owner' || ws.role === 'admin';
  const trimmed = name.trim();

  const rename = async () => {
    setSaving(true);
    const { error } = await authClient.organization.update({ organizationId: ws.id, data: { name: trimmed } });
    setSaving(false);
    if (error) return void toast.error(error.message ?? 'Couldn’t rename the workspace');
    await queryClient.invalidateQueries({ queryKey: meQuery.queryKey });
    await router.invalidate(); // The sidebar reads the workspace from the app's route context.
    toast.success('Workspace renamed');
  };

  return (
    <div className="space-y-6">
      <form
        className="space-y-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (trimmed && trimmed !== ws.name) void rename();
        }}
      >
        <label htmlFor="workspace-name" className="text-sm font-medium">
          Name
        </label>
        <div className="flex gap-2">
          <Input id="workspace-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} disabled={!canRename} />
          {canRename && (
            <Button type="submit" variant="outline" disabled={!trimmed || trimmed === ws.name || saving}>
              {saving ? <Spinner /> : <CheckIcon />} Save
            </Button>
          )}
        </div>
        <p className="text-[13px] text-muted-foreground">
          {canRename ? 'Your team sees it, and so do people who get an invite.' : 'Only the workspace’s owner or an admin can change it.'}
        </p>
      </form>

      {me.workspaces.length > 1 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Your workspaces</p>
          <ul className="divide-y overflow-hidden rounded-lg border">
            {me.workspaces.map((w) => (
              <li key={w.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{w.name}</span>
                  <span className="block text-xs text-muted-foreground capitalize">{w.role}</span>
                </span>
                {w.id === ws.id ? (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <CheckIcon className="size-3.5" /> You’re here
                  </span>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={switching !== null}
                    onClick={() => {
                      setSwitching(w.id);
                      switchWorkspace(w.id).catch((err: Error) => (setSwitching(null), toast.error(err.message)));
                    }}
                  >
                    {switching === w.id ? <Spinner /> : <ArrowRightLeftIcon />} Switch
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
