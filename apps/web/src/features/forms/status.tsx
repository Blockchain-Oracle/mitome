import { cn } from '@mitome/ui/lib/utils';
import type { FormStatus } from '@/lib/api';
import { networkOf } from '@/lib/networks';

const LABEL: Record<FormStatus, string> = { draft: 'Draft', publishing: 'Publishing', live: 'Live', paused: 'Paused', closed: 'Closed' };
const DOT: Record<FormStatus, string> = {
  draft: 'bg-subtle-foreground/50',
  publishing: 'bg-warning animate-pulse',
  live: 'bg-success',
  paused: 'bg-warning',
  closed: 'bg-subtle-foreground',
};

/**
 * A dot and a word, the way Vercel shows deployment state, and which Midnight network a published form is on.
 * A live form before its opening time is Scheduled, after its closing time Ended: that's what people see.
 */
export function FormStatusLabel({
  status,
  network,
  opensAt,
  closesAt,
  className,
}: {
  status: FormStatus;
  network?: string | null;
  opensAt?: number | null;
  closesAt?: number | null;
  className?: string;
}) {
  const now = Date.now() / 1000;
  const scheduled = status === 'live' && !!opensAt && now < opensAt;
  const ended = status === 'live' && !!closesAt && now >= closesAt;
  const word = scheduled ? 'Scheduled' : ended ? 'Ended' : LABEL[status];
  const dot = scheduled ? 'bg-midnight' : ended ? 'bg-subtle-foreground' : DOT[status];
  const when = scheduled ? `Opens ${new Date(opensAt! * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : ended ? `Closed ${new Date(closesAt! * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : undefined;
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs text-muted-foreground', className)} title={when}>
      <span className={cn('size-1.5 rounded-full', dot)} aria-hidden />
      {word}
      {network && status !== 'draft' && <span className="text-subtle-foreground">· {networkOf(network).short}</span>}
    </span>
  );
}
