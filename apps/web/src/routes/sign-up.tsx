import { useState, type FormEvent } from 'react';
import { Link, createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeftIcon, ArrowRightIcon, MailIcon, SparklesIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Input } from '@mitome/ui/components/input';
import { Field, FieldError, FieldLabel } from '@mitome/ui/components/field';
import { Spinner } from '@mitome/ui/components/spinner';
import { OnboardingShell, StepHeading } from '@/components/onboarding';
import { authClient } from '@/lib/auth-client';
import { meQuery, refreshMe } from '@/features/account/queries';

// Step 1 of setup: an account by email link, or "Try it now" with no email at all.
export const Route = createFileRoute('/sign-up')({
  beforeLoad: async ({ context }) => {
    if (await context.queryClient.ensureQueryData(meQuery)) throw redirect({ to: '/home' });
  },
  staticData: { title: 'Create your account' },
  component: SignUp,
});

function SignUp() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'guest'>('idle');
  const [error, setError] = useState<string | null>(null);

  const sendLink = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setState('sending');
    const origin = window.location.origin;
    const { error: failed } = await authClient.signIn.magicLink({
      email,
      callbackURL: `${origin}/home`,
      newUserCallbackURL: `${origin}/setup`,
      errorCallbackURL: `${origin}/sign-in`,
    });
    if (failed) {
      setError(failed.message ?? "We couldn't send the link. Try again.");
      setState('idle');
      return;
    }
    setState('sent');
  };

  const tryIt = async () => {
    setError(null);
    setState('guest');
    const { error: failed } = await authClient.signIn.anonymous();
    if (failed) {
      setError(failed.message ?? "We couldn't start a guest workspace. Try again.");
      setState('idle');
      return;
    }
    await refreshMe(queryClient);
    await navigate({ to: '/setup' });
  };

  const signIn = (
    <Link to="/sign-in" className="text-sm text-muted-foreground hover:text-foreground">
      Already have an account? <span className="font-medium text-foreground">Sign in</span>
    </Link>
  );

  if (state === 'sent') {
    return (
      <OnboardingShell current="account" aside={signIn}>
        <span className="mb-6 flex size-11 items-center justify-center rounded-2xl bg-muted">
          <MailIcon className="size-5" />
        </span>
        <StepHeading
          title="Check your email"
          description={
            <>
              We sent a link to <span className="font-medium text-foreground">{email}</span>. Open it on this device to carry on. It works once and expires in 10 minutes.
            </>
          }
        />
        <Button variant="ghost" className="-ml-3 text-muted-foreground" onClick={() => setState('idle')}>
          <ArrowLeftIcon /> Use a different email
        </Button>
      </OnboardingShell>
    );
  }

  return (
    <OnboardingShell current="account" aside={signIn}>
      <StepHeading
        title="Create your account"
        description="Hand out tickets, seats and invites fairly: one real person, one entry, and nobody keeps anyone’s ID. No password, no wallet."
      />
      <form onSubmit={sendLink} className="max-w-md space-y-4">
        <Field data-invalid={error ? true : undefined}>
          <FieldLabel htmlFor="email">Work or personal email</FieldLabel>
          <Input id="email" type="email" required autoFocus autoComplete="email" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          {error && <FieldError>{error}</FieldError>}
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={state !== 'idle' || !email}>
          {state === 'sending' ? <Spinner /> : null}
          Continue with email
          <ArrowRightIcon data-icon="inline-end" />
        </Button>
      </form>
      <div className="my-8 flex max-w-md items-center gap-3 text-xs text-subtle-foreground">
        <div className="h-px flex-1 bg-border" />
        or
        <div className="h-px flex-1 bg-border" />
      </div>
      <div className="max-w-md space-y-3 rounded-2xl bg-muted/60 p-5">
        <div className="flex items-start gap-3">
          <SparklesIcon className="mt-0.5 size-5 shrink-0" />
          <div className="space-y-1">
            <p className="font-medium">Try it now, no email</p>
            <p className="text-sm text-muted-foreground">
              A real workspace on Midnight’s Preview network, ready in seconds. Keep it later with a passkey or your email.
            </p>
          </div>
        </div>
        <Button variant="outline" className="w-full" onClick={() => void tryIt()} disabled={state !== 'idle'}>
          {state === 'guest' ? <Spinner /> : null}
          Try Mitome now
        </Button>
      </div>
    </OnboardingShell>
  );
}
