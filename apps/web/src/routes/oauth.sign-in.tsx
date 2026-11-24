import { useEffect, useState, type FormEvent } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { FingerprintIcon, MailIcon, SparklesIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Field, FieldError, FieldLabel } from '@mitome/ui/components/field';
import { Input } from '@mitome/ui/components/input';
import { Spinner } from '@mitome/ui/components/spinner';
import { AuthHeading, AuthLayout } from '@/components/auth-layout';
import { meQuery } from '@/features/account/queries';
import { authClient } from '@/lib/auth-client';
import { authorizeUrl, oauthParam } from '@/features/oauth/oauth';

// Where an AI agent's sign-in lands (Better Auth's `loginPage` for OAuth).
// Any of Mitome's sign-ins works; once signed in, the agent's request goes on
// to the consent screen. The request's signed parameters stay in the address.
export const Route = createFileRoute('/oauth/sign-in')({
  staticData: { title: 'Connect an app' },
  component: OAuthSignIn,
});

function OAuthSignIn() {
  const me = useQuery(meQuery);
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'passkey' | 'guest' | 'continuing'>('idle');
  const [error, setError] = useState<string | null>(null);
  const valid = Boolean(oauthParam('client_id'));

  const carryOn = () => {
    setState('continuing');
    window.location.href = authorizeUrl();
  };

  // Already signed in in this browser: straight on to consent.
  useEffect(() => {
    if (valid && me.data) carryOn();
  }, [me.data, valid]);

  if (!valid)
    return (
      <AuthLayout>
        <AuthHeading title="This link is incomplete" description="Start connecting Mitome again from the app you were using (Claude, ChatGPT, Cursor…)." />
      </AuthLayout>
    );

  if (me.isPending || state === 'continuing')
    return (
      <AuthLayout>
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <Spinner /> Continuing…
        </div>
      </AuthLayout>
    );

  const sendLink = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setState('sending');
    // The link signs them in and brings them back to the same request (it may open in a new tab).
    const { error: failed } = await authClient.signIn.magicLink({ email, callbackURL: authorizeUrl(), errorCallbackURL: window.location.href });
    if (failed) {
      setError(failed.message ?? 'We couldn’t send the link. Try again.');
      setState('idle');
      return;
    }
    setState('sent');
  };

  const usePasskey = async () => {
    setError(null);
    setState('passkey');
    const { error: failed } = await authClient.signIn.passkey();
    if (failed) {
      setError(failed.message?.includes('cancel') ? null : 'That passkey didn’t work. Use your email instead.');
      setState('idle');
      return;
    }
    carryOn();
  };

  const tryAsGuest = async () => {
    setError(null);
    setState('guest');
    const { error: failed } = await authClient.signIn.anonymous();
    if (failed) {
      setError(failed.message ?? 'Couldn’t start a guest workspace. Try again.');
      setState('idle');
      return;
    }
    carryOn();
  };

  if (state === 'sent')
    return (
      <AuthLayout>
        <div className="mb-6 flex size-10 items-center justify-center rounded-xl border bg-background">
          <MailIcon className="size-5" />
        </div>
        <AuthHeading
          title="Check your email"
          description={
            <>
              We sent a sign-in link to <span className="font-medium text-foreground">{email}</span>. Open it in this browser to finish connecting.
            </>
          }
        />
      </AuthLayout>
    );

  return (
    <AuthLayout footer="Mitome never asks for a password, and connected apps never see your answers.">
      <AuthHeading title="Sign in to connect" description="An app wants to build forms in your Mitome workspace. Sign in first; you’ll choose what it may do next." />
      <form onSubmit={sendLink} className="space-y-4">
        <Field data-invalid={error ? true : undefined}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" type="email" required autoFocus autoComplete="username webauthn" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          {error && <FieldError>{error}</FieldError>}
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={state !== 'idle' || !email}>
          {state === 'sending' && <Spinner />} Continue with email
        </Button>
      </form>
      <div className="my-6 flex items-center gap-3 text-xs text-subtle-foreground">
        <div className="h-px flex-1 bg-border" />
        or
        <div className="h-px flex-1 bg-border" />
      </div>
      <div className="space-y-2.5">
        <Button variant="outline" size="lg" className="w-full" onClick={() => void usePasskey()} disabled={state !== 'idle'}>
          {state === 'passkey' ? <Spinner /> : <FingerprintIcon />} Sign in with a passkey
        </Button>
        <Button variant="ghost" size="lg" className="w-full text-muted-foreground" onClick={() => void tryAsGuest()} disabled={state !== 'idle'}>
          {state === 'guest' ? <Spinner /> : <SparklesIcon />} Try without an account
        </Button>
      </div>
    </AuthLayout>
  );
}
