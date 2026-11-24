import { createFileRoute, Link, redirect } from '@tanstack/react-router';
import { ArrowLeftIcon } from 'lucide-react';
import { meQuery } from '@/features/account/queries';
import { Door } from '@/features/tickets/door';

// The door for the form's team: full screen, phone first, outside the app's
// sidebar. Signed in is enough; checking tickets in needs no unlocked keys.
export const Route = createFileRoute('/check-in/$formId')({
  staticData: { title: 'Check-in' },
  beforeLoad: async ({ context, location }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (!me) throw redirect({ to: '/sign-in', search: { redirect: location.href } });
  },
  component: CheckIn,
});

function CheckIn() {
  const { formId } = Route.useParams();
  return (
    <Door
      access={{ kind: 'team', formId }}
      back={
        <nav className="border-b bg-background px-4 py-2.5 sm:px-6">
          <Link to="/forms/$formId" params={{ formId }} search={{ tab: 'share' }} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeftIcon className="size-4" /> Back to the form
          </Link>
        </nav>
      }
    />
  );
}
