import { useState } from 'react';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { CheckIcon, LockIcon, XIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { MidnightMark } from '@mitome/ui/components/midnight-mark';
import { Spinner } from '@mitome/ui/components/spinner';
import { AuthLayout } from '@/components/auth-layout';
import { meQuery } from '@/features/account/queries';
import { authClient } from '@/lib/auth-client';
import { appMark, oauthParam, redirectHost, SCOPE_WORDS } from '@/features/oauth/oauth';

// Better Auth's `consentPage`: the person decides what an AI agent may do in
// their workspace. The agent only ever gets what's listed; answers stay sealed
// whatever they choose.
export const Route = createFileRoute('/oauth/consent')({
  staticData: { title: 'Connect an app' },
  beforeLoad: async ({ context, location }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (!me) throw redirect({ href: `/oauth/sign-in${location.searchStr}` });
    return { me };
  },
  component: Consent,
});

type PublicClient = { client_id: string; client_name?: string; client_uri?: string; logo_uri?: string };

function Consent() {
  const { me } = Route.useRouteContext();
  const clientId = oauthParam('client_id') ?? '';
  const client = useQuery({
    queryKey: ['oauth-client', clientId],
    queryFn: async () => {
      const { data, error } = await authClient.$fetch<PublicClient>('/oauth2/public-client', { query: { client_id: clientId } });
      if (error) throw new Error(error.message ?? 'Unknown app');
      return data;
    },
    enabled: Boolean(clientId),
    retry: false,
  });
  const [busy, setBusy] = useState<'allow' | 'deny' | null>(null);
  const [done, setDone] = useState<{ accepted: boolean; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const host = redirectHost();
  const backTo = destinationWords(host);
  const scopes = (oauthParam('scope') ?? '').split(' ').filter((s) => SCOPE_WORDS[s]);
  const name = client.data?.client_name || host || 'This app';
  const mark = appMark(name, host);

  const decide = async (accept: boolean) => {
    setBusy(accept ? 'allow' : 'deny');
    setError(null);
    const { data, error: failed } = await authClient.$fetch<{ redirect?: boolean; url?: string }>('/oauth2/consent', { method: 'POST', body: { accept } });
    if (failed || !data?.url) {
      setError(failed?.message ?? 'That didn’t go through. Start again from the app.');
      setBusy(null);
      return;
    }
    // Desktop apps (claude://…) and command-line tools (http://127.0.0.1…) take the code without this tab
    // going anywhere, so say it's done rather than spinning on.
    setDone({ accepted: accept, url: data.url });
    setBusy(null);
    window.location.href = data.url;
  };

  const appIcon = client.data?.logo_uri ? (
    <img src={client.data.logo_uri} alt="" className="size-10 rounded-xl border object-contain" />
  ) : mark ? (
    <span className="flex size-10 items-center justify-center rounded-xl border bg-background" style={{ color: `#${mark.hex}` }}>
      <svg viewBox="0 0 24 24" className="size-5 fill-current" aria-hidden>
        <path d={mark.path} />
      </svg>
    </span>
  ) : (
    <span className="flex size-10 items-center justify-center rounded-xl border bg-muted text-sm font-medium">{name.charAt(0).toUpperCase()}</span>
  );

  if (done)
    return (
      <AuthLayout footer="You can close this tab.">
        <div className="mb-6 flex items-center gap-3">
          {appIcon}
          <span className="text-subtle-foreground">→</span>
          <span className="flex size-10 items-center justify-center rounded-xl border bg-background">
            <img src="/favicon.svg" alt="Mitome" className="size-6" />
          </span>
        </div>
        <h1 className="text-[22px] leading-snug font-title tracking-tight text-balance">{done.accepted ? `${name} is connected` : `${name} wasn’t connected`}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {done.accepted
            ? `Go back to ${backTo ?? 'the app'} and carry on. You can disconnect it any time in Settings, under AI agents.`
            : `Nothing was shared. Go back to ${backTo ?? 'the app'}.`}
        </p>
        {backTo && (
          <Button asChild variant="outline" size="lg" className="mt-6 w-full">
            <a href={done.url}>Open {backTo}</a>
          </Button>
        )}
      </AuthLayout>
    );

  return (
    <AuthLayout footer={backTo ? `After you choose, you go back to ${backTo}.` : undefined}>
      <div className="mb-6 flex items-center gap-3">
        {appIcon}
        <span className="text-subtle-foreground">→</span>
        <span className="flex size-10 items-center justify-center rounded-xl border bg-background">
          <img src="/favicon.svg" alt="Mitome" className="size-6" />
        </span>
      </div>
      <h1 className="text-[22px] leading-snug font-title tracking-tight text-balance">
        {client.isPending ? 'An app' : name} wants to work in <span className="text-muted-foreground">{me.workspace?.name ?? 'your workspace'}</span>
      </h1>
      {host && <p className="mt-1.5 text-sm text-muted-foreground">It will be connected through {host === 'claude://claude.ai' ? 'the Claude app' : host}.</p>}

      <ul className="mt-6 space-y-2.5 text-sm">
        {scopes.map((s) => (
          <li key={s} className="flex gap-2.5">
            <CheckIcon className="mt-0.5 size-4 shrink-0 text-seal" />
            {SCOPE_WORDS[s]}
          </li>
        ))}
      </ul>
      <div className="mt-5 flex gap-2.5 rounded-xl bg-midnight-soft px-4 py-3.5 text-sm">
        <LockIcon className="mt-0.5 size-4 shrink-0 text-midnight" />
        <p>
          It can never read answers. They’re sealed in each person’s browser to your team’s keys, and recorded on{' '}
          <span className="inline-flex items-center gap-1 font-medium">
            <MidnightMark className="size-3.5 text-midnight" title="" aria-hidden /> Midnight
          </span>
          . Pausing or closing a form also stays with you.
        </p>
      </div>
      {client.isError && <p className="mt-4 text-sm text-destructive">Mitome doesn’t know this app. Start connecting again from the app.</p>}
      {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
      <div className="mt-7 flex gap-2.5">
        <Button variant="outline" size="lg" className="flex-1" onClick={() => void decide(false)} disabled={busy !== null}>
          {busy === 'deny' ? <Spinner /> : <XIcon />} Cancel
        </Button>
        <Button size="lg" className="flex-1" onClick={() => void decide(true)} disabled={busy !== null || client.isError}>
          {busy === 'allow' ? <Spinner /> : <CheckIcon />} Allow
        </Button>
      </div>
    </AuthLayout>
  );
}

/** Where the code goes back to, in words: "the Claude app", "claude.ai", "an app on this computer". */
function destinationWords(host: string | null): string | null {
  if (!host) return null;
  if (host.startsWith('claude://')) return 'the Claude app';
  if (/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)) return 'the app on this computer';
  if (host.includes('://')) return 'the app';
  return host;
}
