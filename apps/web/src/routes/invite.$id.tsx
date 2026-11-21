import { useState } from 'react';
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { UsersIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Spinner } from '@mitome/ui/components/spinner';
import { AuthHeading, AuthLayout } from '@/components/auth-layout';
import { meQuery, refreshMe } from '@/features/account/queries';
import { authClient } from '@/lib/auth-client';

// Where an invitation email lands. Sign in first (as the invited address), then
// join; someone new sets up their keys next, and the team's next visit to
// Settings adds their key to every form.
export const Route = createFileRoute('/invite/$id')({
  staticData: { title: 'Invitation' },
  beforeLoad: async ({ context, params }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (!me) throw redirect({ to: '/sign-in', search: { redirect: `/invite/${params.id}` } });
    return { me };
  },
  component: Invitation,
});

function Invitation() {
  const { id } = Route.useParams();
  const { me } = Route.useRouteContext();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const [error, setError] = useState<string | undefined>();
  const invitation = useQuery({
    queryKey: ['invitation', id],
    queryFn: async () => {
      const { data, error: e } = await authClient.organization.getInvitation({ query: { id } });
      if (e) throw new Error(e.message);
      return data;
    },
    retry: false,
  });

  const accept = async () => {
    setBusy('accept');
    setError(undefined);
    const { data, error: e } = await authClient.organization.acceptInvitation({ invitationId: id });
    if (e || !data) {
      setBusy(null);
      return setError(e?.message ?? 'Couldn’t join. Try again.');
    }
    await authClient.organization.setActive({ organizationId: data.invitation.organizationId });
    const fresh = await refreshMe(queryClient);
    await navigate({ to: fresh?.setup.vault ? '/forms' : '/setup' });
  };
  const decline = async () => {
    setBusy('decline');
    await authClient.organization.rejectInvitation({ invitationId: id });
    await navigate({ to: '/forms' });
  };

  if (invitation.isPending)
    return (
      <AuthLayout>
        <Spinner />
      </AuthLayout>
    );

  if (invitation.error || !invitation.data)
    return (
      <AuthLayout>
        <AuthHeading
          title="This invitation can’t be used"
          description={
            <>
              It may have expired or been cancelled, or it was sent to another address. You’re signed in as <strong>{me.user.email}</strong>.
            </>
          }
        />
        <Button variant="outline" onClick={() => void navigate({ to: '/forms' })}>
          Go to your forms
        </Button>
      </AuthLayout>
    );

  const inv = invitation.data;
  return (
    <AuthLayout>
      <span className="flex size-10 items-center justify-center rounded-full bg-muted">
        <UsersIcon className="size-5" />
      </span>
      <AuthHeading
        title={`Join ${inv.organizationName}`}
        description={
          <>
            {inv.inviterEmail} invited you as {inv.role === 'admin' ? 'an admin' : 'a member'}. You’ll build forms together and read their answers with your own key.
          </>
        }
      />
      <div className="flex gap-2">
        <Button onClick={() => void accept()} disabled={busy !== null}>
          {busy === 'accept' && <Spinner />}
          Join {inv.organizationName}
        </Button>
        <Button variant="ghost" onClick={() => void decline()} disabled={busy !== null}>
          {busy === 'decline' && <Spinner />}
          Decline
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </AuthLayout>
  );
}
