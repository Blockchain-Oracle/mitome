import { useState, type FormEvent } from 'react';
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import { LockKeyholeOpenIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@mitome/ui/components/field';
import { Textarea } from '@mitome/ui/components/textarea';
import { Spinner } from '@mitome/ui/components/spinner';
import { AuthHeading, AuthLayout } from '@/components/auth-layout';
import { meQuery } from '@/features/account/queries';
import { restoreKeys } from '@/features/keys/setup';
import { setUnlockedKeys } from '@/features/keys/unlocked';
import { authClient } from '@/lib/auth-client';

export const Route = createFileRoute('/unlock')({
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (!me) throw redirect({ to: '/sign-in', search: { redirect: '/unlock' } });
    if (!me.setup.vault) throw redirect({ to: '/setup' });
    const { unlockedKeys } = await import('@/features/keys/unlocked');
    if (await unlockedKeys(me.user.id)) throw redirect({ to: '/forms' });
    return { me };
  },
  staticData: { title: 'Unlock' },
  component: Unlock,
});

/** A new device: the recovery key opens this person's keys from the encrypted vault. */
function Unlock() {
  const { me } = Route.useRouteContext();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      setUnlockedKeys(me.user.id, await restoreKeys(me.user.id, text));
      await navigate({ to: '/forms' });
    } catch (err) {
      setError(err instanceof Error ? err.message : "That key didn't work");
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      footer={
        <button className="underline-offset-4 hover:underline" onClick={() => void authClient.signOut().then(() => (window.location.href = '/sign-in'))}>
          Not {me.user.email}? Sign out
        </button>
      }
    >
      <div className="mb-6 flex size-10 items-center justify-center rounded-xl border bg-background">
        <LockKeyholeOpenIcon className="size-5" />
      </div>
      <AuthHeading title="Unlock on this device" description="Enter the recovery key you saved when you set up Mitome. Your answers stay encrypted until you do." />
      <form onSubmit={submit} className="space-y-4">
        <Field data-invalid={error ? true : undefined}>
          <FieldLabel htmlFor="recovery">Recovery key</FieldLabel>
          <Textarea
            id="recovery"
            required
            autoFocus
            rows={3}
            spellCheck={false}
            autoComplete="off"
            placeholder="ABCD-EFGH-…"
            className="font-mono text-sm uppercase"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {error ? <FieldError>{error}</FieldError> : <FieldDescription>Spaces, dashes and lower case are fine.</FieldDescription>}
        </Field>
        <Button type="submit" size="lg" className="h-10 w-full" disabled={busy || text.trim().length < 50}>
          {busy && <Spinner />}
          Unlock
        </Button>
      </form>
    </AuthLayout>
  );
}
