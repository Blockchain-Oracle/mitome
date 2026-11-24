import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider, createRouter } from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import '@fontsource-variable/source-serif-4';
import '@mitome/ui/globals.css';

import { routeTree } from './routeTree.gen';
import { QUERY_STALE_MS } from './lib/constants';
import { RouteError } from './components/route-error';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: QUERY_STALE_MS, retry: 1 },
  },
});

const router = createRouter({
  routeTree,
  context: { queryClient },
  // Start loading a page's code and data when the pointer rests on its link.
  defaultPreload: 'intent',
  // TanStack Query decides freshness, so the router never caches loader data itself.
  defaultPreloadStaleTime: 0,
  defaultErrorComponent: RouteError,
  scrollRestoration: true,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
  interface StaticDataRouteOption {
    /** Shown in the header breadcrumb and the browser tab. */
    title?: string;
    /** A page people reach from outside (a form, a receipt): the tab shows its own title alone. */
    standalone?: boolean;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
