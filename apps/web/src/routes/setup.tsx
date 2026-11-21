import { useEffect, useState } from 'react';
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { CheckIcon, CopyIcon, DownloadIcon, KeyRoundIcon } from 'lucide-react';
import { toast } from '@mitome/ui/components/sonner';
import { Button } from '@mitome/ui/components/button';
import { Spinner } from '@mitome/ui/components/spinner';
import { AuthHeading, AuthLayout } from '@/components/auth-layout';
import { meQuery, refreshMe } from '@/features/account/queries';
import { createKeys, createWorkspaceKey, saveKeys, type NewKeys } from '@/features/keys/setup';
import { setUnlockedKeys } from '@/features/keys/unlocked';

/** Where to continue after setting up keys (an invitation, say); local paths only. */
const localPath = (v: unknown) => (typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') ? v : undefined);

export const Route = createFileRoute('/setup')({
  validateSearch: (s: Record<string, unknown>): { redirect?: string } => ({ redirect: localPath(s['redirect']) }),
  beforeLoad: async ({ context, search }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (!me) throw redirect({ to: '/sign-in', search: { redirect: '/setup' } });
    if (me.setup.vault) {
      const { unlockedKeys } = await import('@/features/keys/unlocked');
      throw redirect({ to: (await unlockedKeys(me.user.id)) ? (search.redirect ?? '/forms') : '/unlock' });
    }
    return { me };
  },
  staticData: { title: 'Set up your keys' },
  component: Setup,
});

/**
 * First sign-in: make this person's keys in the browser and show the recovery
 * key once. Answers to their forms are sealed to these keys; Mitome only ever
 * holds them encrypted, so it can't read answers, and it can't reset the key.
 */
function Setup() {
  const { me } = Route.useRouteContext();
  const navigate = useNavigate();
  const { redirect: next } = Route.useSearch();
  const queryClient = useQueryClient();
  const [keys, setKeys] = useState<NewKeys | null>(null);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void createKeys(me.user.id).then(setKeys);
  }, [me.user.id]);

  const copy = async () => {
    if (!keys) return;
    await navigator.clipboard.writeText(keys.recoveryKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const download = () => {
    if (!keys) return;
    const text = `Mitome recovery key for ${me.user.email}\n\n${keys.recoveryKey}\n\nKeep this somewhere safe, like a password manager. It is the only way to read your forms' answers on a new device. Mitome can't recover it for you.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'mitome-recovery-key.txt' });
    a.click();
    URL.revokeObjectURL(url);
    setSaved(true);
  };

  const finish = async () => {
    if (!keys) return;
    setBusy(true);
    try {
      await saveKeys(me.user.id, keys);
      setUnlockedKeys(me.user.id, keys.contents);
      const workspace = me.workspace;
      if (workspace && !me.setup.workspaceKey && ['owner', 'admin'].some((r) => workspace.role.includes(r))) {
        await createWorkspaceKey(workspace.id, me.user.id, keys.contents);
      }
      await refreshMe(queryClient);
      await navigate({ to: next ?? '/forms' });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Setting up your keys failed. Try again.');
      setBusy(false);
    }
  };

  return (
    <AuthLayout footer="Your recovery key never leaves this page unless you copy or download it.">
      <div className="mb-6 flex size-10 items-center justify-center rounded-xl border bg-background">
        <KeyRoundIcon className="size-5" />
      </div>
      <AuthHeading
        title="Save your recovery key"
        description="Answers to your forms are encrypted so only you and your teammates can read them. This key unlocks them on a new device. Mitome never sees it and can't reset it."
      />
      <div className="rounded-xl border bg-background p-4">
        {keys ? (
          <p className="grid grid-cols-4 gap-x-3 gap-y-2 font-mono text-[13px] tracking-wide select-all sm:text-sm" aria-label="Recovery key">
            {keys.recoveryKey.split('-').map((group, i) => (
              <span key={i}>{group}</span>
            ))}
          </p>
        ) : (
          <div className="flex h-[124px] items-center justify-center gap-2 text-sm text-muted-foreground">
            <Spinner />
            Making your keys…
          </div>
        )}
      </div>
      <div className="mt-3 flex gap-2">
        <Button variant="outline" className="flex-1" onClick={copy} disabled={!keys}>
          {copied ? <CheckIcon /> : <CopyIcon />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
        <Button variant="outline" className="flex-1" onClick={download} disabled={!keys}>
          <DownloadIcon />
          Download
        </Button>
      </div>
      <label className="mt-6 flex cursor-pointer items-start gap-3 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-foreground" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        <span>I've saved my recovery key somewhere safe, like a password manager.</span>
      </label>
      <Button size="lg" className="mt-6 h-10 w-full" disabled={!keys || !saved || busy} onClick={finish}>
        {busy && <Spinner />}
        Continue
      </Button>
    </AuthLayout>
  );
}
