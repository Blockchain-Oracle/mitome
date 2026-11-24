import { Link, useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { useQuery, useQueryErrorResetBoundary } from '@tanstack/react-query';
import { useEffect } from 'react';
import { ArrowLeftIcon, ArrowRightLeftIcon, RotateCwIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { MitomeMark } from '@mitome/ui/components/mitome-mark';
import { meQuery } from '@/features/account/queries';
import { ApiError } from '@/lib/api';
import { switchWorkspace } from '@/features/account/workspaces';

/**
 * Shown when a page fails to load or render, saying which of three things happened: it isn't here (a link to
 * another workspace's form, or something deleted), this device is offline, or Mitome failed. Retrying refetches.
 */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const queryReset = useQueryErrorResetBoundary();
  const me = useQuery({ ...meQuery, enabled: error instanceof ApiError });

  useEffect(() => {
    queryReset.reset();
  }, [queryReset]);

  const missing = error instanceof ApiError && (error.status === 404 || error.status === 403);
  const offline = !missing && typeof navigator !== 'undefined' && !navigator.onLine;
  const workspace = me.data?.workspace?.name;
  // Other workspaces you're in: the link may be one of theirs (a teammate's, or an agent's).
  const others = (me.data?.workspaces ?? []).filter((w) => w.id !== me.data?.workspace?.id).slice(0, 3);
  const words = missing
    ? {
        title: 'This isn’t in your workspace',
        text: `${others.length ? 'It may be in another of your workspaces' : 'It’s in a workspace you’re not part of'}, or it was deleted.${workspace ? ` You’re in ${workspace}.` : ''}`,
      }
    : offline
      ? { title: 'You’re offline', text: 'Check your connection, then try again.' }
      : { title: 'This page didn’t load', text: 'Something went wrong on our side. Trying again usually fixes it.' };

  return (
    <div role="alert" className="flex min-h-[60svh] flex-col items-center justify-center gap-5 p-6 text-center">
      <MitomeMark className="size-8 text-subtle-foreground" />
      <div className="max-w-sm space-y-1.5">
        <h1 className="text-lg font-title tracking-tight">{words.title}</h1>
        <p className="text-sm text-muted-foreground">{words.text}</p>
      </div>
      {missing ? (
        <div className="flex flex-col items-center gap-3">
          {others.length > 0 && (
            <div className="flex flex-wrap justify-center gap-2">
              {others.map((w) => (
                <Button key={w.id} onClick={() => void switchWorkspace(w.id, window.location.pathname + window.location.search)}>
                  <ArrowRightLeftIcon />
                  Open in {w.name}
                </Button>
              ))}
            </div>
          )}
          <Button asChild variant="outline">
            <Link to="/forms">
              <ArrowLeftIcon />
              Your forms
            </Link>
          </Button>
        </div>
      ) : (
        <Button
          variant="outline"
          onClick={() => {
            reset();
            void router.invalidate();
          }}
        >
          <RotateCwIcon />
          Try again
        </Button>
      )}
      {import.meta.env.DEV && !missing && (
        <pre className="max-w-xl overflow-x-auto rounded-lg border bg-muted p-3 text-left text-xs text-muted-foreground">
          {error instanceof Error ? error.message : String(error)}
        </pre>
      )}
    </div>
  );
}
