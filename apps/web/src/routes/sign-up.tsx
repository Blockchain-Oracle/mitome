import { createFileRoute, redirect } from '@tanstack/react-router';

// Signing up and signing in are one card now (as on Luma): /sign-up keeps old links working.
export const Route = createFileRoute('/sign-up')({
  beforeLoad: () => {
    throw redirect({ to: '/sign-in', replace: true });
  },
});
