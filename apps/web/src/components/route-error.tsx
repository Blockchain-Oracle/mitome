import { useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { useQueryErrorResetBoundary } from '@tanstack/react-query';
import { useEffect } from 'react';
import { RotateCwIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { MitomeMark } from '@mitome/ui/components/mitome-mark';

/** Shown when a page fails to load or render. Retrying refetches its data. */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const queryReset = useQueryErrorResetBoundary();

  useEffect(() => {
    queryReset.reset();
  }, [queryReset]);

  return (
    <div role="alert" className="flex min-h-[60svh] flex-col items-center justify-center gap-5 p-6 text-center">
      <MitomeMark className="size-8 text-subtle-foreground" />
      <div className="max-w-sm space-y-1.5">
        <h1 className="text-lg font-title tracking-tight">This page didn’t load</h1>
        <p className="text-sm text-muted-foreground">Something went wrong on our side. Trying again usually fixes it.</p>
      </div>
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
      {import.meta.env.DEV && (
        <pre className="max-w-xl overflow-x-auto rounded-lg border bg-muted p-3 text-left text-xs text-muted-foreground">
          {error instanceof Error ? error.message : String(error)}
        </pre>
      )}
    </div>
  );
}
