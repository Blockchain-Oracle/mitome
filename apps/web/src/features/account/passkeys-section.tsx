import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FingerprintIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Spinner } from '@mitome/ui/components/spinner';
import { authClient } from '@/lib/auth-client';

interface Passkey {
  id: string;
  name?: string | null;
  deviceType?: string;
  createdAt: string | Date;
}

const passkeysQuery = {
  queryKey: ['passkeys'] as const,
  queryFn: async () => {
    const { data, error } = await authClient.passkey.listUserPasskeys();
    if (error) throw new Error(error.message);
    return (data ?? []) as Passkey[];
  },
};

/** Sign in with Face ID, Touch ID, Windows Hello or a security key instead of an email link. */
export function PasskeysSection() {
  const queryClient = useQueryClient();
  const { data: passkeys, isPending } = useQuery(passkeysQuery);
  const [error, setError] = useState<string | undefined>();
  const refresh = () => queryClient.invalidateQueries({ queryKey: passkeysQuery.queryKey });
  const add = useMutation({
    mutationFn: async () => {
      const result = await authClient.passkey.addPasskey({ name: navigator.platform ? `Passkey on ${navigator.platform}` : 'Passkey' });
      if (result?.error) throw new Error(result.error.message);
    },
    onSuccess: () => (setError(undefined), refresh()),
    // Cancelling the system prompt isn't an error worth showing.
    onError: (e: Error) => !/cancel|abort|not allowed/i.test(e.message) && setError(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error: e } = await authClient.passkey.deletePasskey({ id });
      if (e) throw new Error(e.message);
    },
    onSuccess: refresh,
    onError: (e: Error) => setError(e.message),
  });

  return (
    <div className="max-w-2xl space-y-4">
      {isPending ? (
        <Spinner />
      ) : passkeys?.length ? (
        <ul className="divide-y rounded-xl border">
          {passkeys.map((p) => (
            <li key={p.id} className="flex items-center gap-3 p-3">
              <FingerprintIcon className="size-4 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{p.name || 'Passkey'}</p>
                <p className="text-xs text-muted-foreground">
                  Added {new Date(p.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}
                  {p.deviceType === 'multiDevice' ? ' · synced across your devices' : ''}
                </p>
              </div>
              <Button variant="ghost" size="icon-sm" aria-label={`Remove ${p.name || 'passkey'}`} onClick={() => remove.mutate(p.id)}>
                <Trash2Icon />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No passkeys yet. You sign in with an email link.</p>
      )}
      <Button variant="outline" onClick={() => add.mutate()} disabled={add.isPending}>
        {add.isPending ? <Spinner /> : <PlusIcon />}
        Add a passkey
      </Button>
      <p className="text-xs text-muted-foreground">A passkey signs you in to Mitome. Your recovery key is still what opens answers on a new device.</p>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
