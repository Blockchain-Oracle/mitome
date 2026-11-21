import { AlertTriangleIcon, ShieldCheckIcon } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@mitome/ui/components/popover';
import { Spinner } from '@mitome/ui/components/spinner';
import { cn } from '@mitome/ui/lib/utils';
import type { IntegritySummary } from './use-results';

/**
 * "47 receipts on Midnight, 47 answers here, all signatures valid": the check
 * that Mitome stored exactly what people sent, no more and no less.
 */
export function IntegrityBadge({ s }: { s: IntegritySummary }) {
  if (!s.checked)
    return (
      <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner className="size-3.5" />
        Checking against Midnight…
      </span>
    );
  const ok = s.problems === 0 && s.missing === 0;
  return (
    <Popover>
      <PopoverTrigger className={cn('inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium transition-colors hover:bg-muted', ok ? 'text-verified' : 'text-warning')}>
        {ok ? <ShieldCheckIcon className="size-4" /> : <AlertTriangleIcon className="size-4" />}
        {ok ? `All ${s.verified} verified on Midnight` : `${s.problems + s.missing} ${s.problems + s.missing === 1 ? 'answer needs' : 'answers need'} attention`}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-3 text-sm">
        <p className="font-medium">How this is checked</p>
        <p className="text-muted-foreground">
          Your browser read this form’s receipts straight from Midnight and compared them with the answers Mitome stores. Each answer is signed by a key only its sender had,
          and the chain recorded that key.
        </p>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 tabular-nums">
          <dt className="text-muted-foreground">Receipts on Midnight</dt>
          <dd>{s.onChain}</dd>
          <dt className="text-muted-foreground">Answers stored by Mitome</dt>
          <dd>{s.stored}</dd>
          <dt className="text-muted-foreground">Verified</dt>
          <dd className="text-verified">{s.verified}</dd>
          <dt className="text-muted-foreground">Deleted by their senders</dt>
          <dd>{s.deleted}</dd>
          {s.missing > 0 && (
            <>
              <dt className="text-warning">On Midnight, missing here</dt>
              <dd className="text-warning">{s.missing}</dd>
            </>
          )}
          {s.problems > 0 && (
            <>
              <dt className="text-destructive">Altered or not on Midnight</dt>
              <dd className="text-destructive">{s.problems}</dd>
            </>
          )}
        </dl>
        {s.missing > 0 && <p className="text-xs text-muted-foreground">Missing answers can be ones still being recorded; this refreshes on its own.</p>}
      </PopoverContent>
    </Popover>
  );
}
