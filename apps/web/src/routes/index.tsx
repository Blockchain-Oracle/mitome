import { createFileRoute, redirect } from '@tanstack/react-router';
import { meQuery } from '@/features/account/queries';

// The app's front door: your forms when signed in, otherwise a new account (sign-in is one link away).
export const Route = createFileRoute('/')({
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    throw redirect({ to: me ? '/home' : '/sign-up', replace: true });
  },
});
