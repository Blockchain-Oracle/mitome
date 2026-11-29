import { useEffect, useRef, useState } from 'react';
import { Link, createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@mitome/ui/components/button';
import { Seal } from '@mitome/ui/components/seal';
import { AuthLayout } from '@/components/auth-layout';
import { authClient } from '@/lib/auth-client';
import { meQuery, refreshMe } from '@/features/account/queries';

/**
 * "Try it now" from the landing page: a real guest workspace in one click, with no email
 * (Tally's "No signup required", Partiful's build-before-you-sign-in). Signed-in people go home.
 */
export const Route = createFileRoute('/try')({
  beforeLoad: async ({ context }) => {
    if (await context.queryClient.ensureQueryData(meQuery)) throw redirect({ to: '/home' });
  },
  staticData: { title: 'Try Mitome' },
  component: Try,
});

function Try() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setError(null);
    const { error: failed } = await authClient.signIn.anonymous();
    if (failed) return setError(failed.message ?? 'We couldn’t start a guest workspace.');
    await refreshMe(queryClient);
    await navigate({ to: '/setup' });
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AuthLayout>
      <div className="flex flex-col items-center gap-4 py-6 text-center">
        <Seal className="size-14 animate-pulse" />
        <p className="text-xl font-title tracking-tight">{error ? 'That didn’t work' : 'Making your workspace…'}</p>
        <p className="max-w-xs text-sm text-muted-foreground">{error ?? 'A real one, on Midnight. No email, no wallet.'}</p>
        {error && (
          <div className="flex gap-2">
            <Button onClick={() => void start()}>Try again</Button>
            <Button variant="ghost" asChild>
              <Link to="/sign-in">Sign in instead</Link>
            </Button>
          </div>
        )}
      </div>
    </AuthLayout>
  );
}
