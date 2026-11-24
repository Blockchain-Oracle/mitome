import { useEffect, useState, type FormEvent } from 'react';
import { Link, createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeftIcon, FingerprintIcon, MailIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Input } from '@mitome/ui/components/input';
import { Field, FieldError, FieldLabel } from '@mitome/ui/components/field';
import { Spinner } from '@mitome/ui/components/spinner';
import { AuthHeading, AuthLayout } from '@/components/auth-layout';
import { authClient } from '@/lib/auth-client';
import { meQuery, refreshMe } from '@/features/account/queries';

export const Route = createFileRoute('/sign-in')({
  // A plain validator rather than zod: this file's route options are in the main bundle.
  validateSearch: (s: Record<string, unknown>): { redirect?: string; error?: string; notice?: 'keep-device' } => ({
    redirect: typeof s['redirect'] === 'string' && s['redirect'].startsWith('/') && !s['redirect'].startsWith('//') ? s['redirect'] : undefined,
    error: typeof s['error'] === 'string' ? s['error'].slice(0, 100) : undefined,
    notice: s['notice'] === 'keep-device' ? 'keep-device' : undefined,
  }),
  beforeLoad: async ({ context, search }) => {
    if (await context.queryClient.ensureQueryData(meQuery)) throw redirect({ to: search.redirect ?? '/home' });
  },
  staticData: { title: 'Sign in' },
  component: SignIn,
});

const LINK_ERRORS: Record<string, string> = {
  INVALID_TOKEN: 'That sign-in link has expired or was already used. Ask for a new one.',
  EXPIRED_TOKEN: 'That sign-in link has expired. Ask for a new one.',
  link: 'That sign-in link has expired or was already used. Ask for a new one.',
};

function SignIn() {
  const { redirect: next, error: linkError, notice } = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'passkey'>('idle');
  const [error, setError] = useState<string | null>(linkError ? (LINK_ERRORS[linkError] ?? LINK_ERRORS['link']!) : null);

  const signedIn = async () => {
    await refreshMe(queryClient);
    await navigate({ to: next ?? '/home' });
  };

  // Offer saved passkeys in the email field's autofill (conditional UI).
  useEffect(() => {
    if (!window.PublicKeyCredential?.isConditionalMediationAvailable) return;
    void window.PublicKeyCredential.isConditionalMediationAvailable().then((ok) => {
      if (ok) void authClient.signIn.passkey({ autoFill: true, fetchOptions: { onSuccess: () => void signedIn() } });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendLink = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setState('sending');
    const origin = window.location.origin;
    const { error: failed } = await authClient.signIn.magicLink({
      email,
      callbackURL: `${origin}${next ?? '/home'}`,
      // Someone new sets up their keys first, then carries on (to an invitation, say).
      newUserCallbackURL: `${origin}/setup${next ? `?redirect=${encodeURIComponent(next)}` : ''}`,
      errorCallbackURL: `${origin}/sign-in`,
    });
    if (failed) {
      setError(failed.message ?? "We couldn't send the link. Try again.");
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
      setError(failed.message?.includes('cancel') ? null : "That passkey didn't work. Use your email instead.");
      setState('idle');
      return;
    }
    await signedIn();
  };

  if (state === 'sent') {
    return (
      <AuthLayout>
        <div className="mb-6 flex size-10 items-center justify-center rounded-xl border bg-background">
          <MailIcon className="size-5" />
        </div>
        <AuthHeading
          title="Check your email"
          description={
            <>
              We sent a sign-in link to <span className="font-medium text-foreground">{email}</span>. It works once and expires in 10 minutes.
            </>
          }
        />
        <Button variant="ghost" className="-ml-2.5 text-muted-foreground" onClick={() => setState('idle')}>
          <ArrowLeftIcon />
          Use a different email
        </Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      footer="Mitome never asks for a password."
      aside={
        <Link to="/sign-up" className="text-sm text-muted-foreground hover:text-foreground">
          New to Mitome? <span className="font-medium text-foreground">Create an account</span>
        </Link>
      }
    >
      <AuthHeading title="Welcome back" description="Sign in with the email link or the passkey you set up." />
      {notice === 'keep-device' && (
        <p className="mb-6 rounded-lg bg-muted/70 px-3.5 py-3 text-sm text-muted-foreground">
          To keep a guest workspace, open the email link in the same browser where you started it. Nothing changed.
        </p>
      )}
      <form onSubmit={sendLink} className="space-y-4">
        <Field data-invalid={error ? true : undefined}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input
            id="email"
            type="email"
            required
            autoFocus
            autoComplete="username webauthn"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {error && <FieldError>{error}</FieldError>}
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={state !== 'idle' || !email}>
          {state === 'sending' ? <Spinner /> : null}
          Continue with email
        </Button>
      </form>
      <div className="my-6 flex items-center gap-3 text-xs text-subtle-foreground">
        <div className="h-px flex-1 bg-border" />
        or
        <div className="h-px flex-1 bg-border" />
      </div>
      <Button variant="outline" size="lg" className="w-full" onClick={usePasskey} disabled={state !== 'idle'}>
        {state === 'passkey' ? <Spinner /> : <FingerprintIcon />}
        Sign in with a passkey
      </Button>
    </AuthLayout>
  );
}
