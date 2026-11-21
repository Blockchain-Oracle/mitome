import { Link, Outlet, createRootRouteWithContext, useMatches } from '@tanstack/react-router';
import type { QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Button } from '@mitome/ui/components/button';
import { MitomeMark } from '@mitome/ui/components/mitome-mark';

// The root route is never code-split, so it stays bare: everything here loads
// on every page, including the respondent's form. The owner app's tooltips and
// toasts live in its own layout (_app.tsx).
export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: Root,
  notFoundComponent: NotFound,
});

function Root() {
  useDocumentTitle();
  return <Outlet />;
}

/** "Forms · Mitome": the deepest route that names itself wins. */
function useDocumentTitle() {
  const { title, standalone } = useMatches({
    select: (matches) => {
      const m = matches.findLast((x) => x.staticData.title);
      return { title: (m?.loaderData as { crumb?: string } | undefined)?.crumb ?? m?.staticData.title, standalone: !!m?.staticData.standalone };
    },
    structuralSharing: true,
  });
  useEffect(() => {
    document.title = title ? (standalone ? title : `${title} · Mitome`) : 'Mitome';
  }, [title, standalone]);
}

function NotFound() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-background p-6 text-center">
      <MitomeMark className="size-8" />
      <div className="space-y-1.5">
        <h1 className="text-2xl font-title tracking-tight">This page doesn't exist</h1>
        <p className="text-sm text-muted-foreground">The link may be wrong, or the page was moved.</p>
      </div>
      <Button asChild variant="outline">
        <Link to="/forms">Go to your forms</Link>
      </Button>
    </main>
  );
}
