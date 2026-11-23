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

/** A dot and a word, the way Vercel shows deployment state, and which Midnight network a published form is on. */
export function FormStatusLabel({ status, network, className }: { status: FormStatus; network?: string | null; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs text-muted-foreground', className)}>
      <span className={cn('size-1.5 rounded-full', DOT[status])} aria-hidden />
      {LABEL[status]}
      {network && status !== 'draft' && <span className="text-subtle-foreground">· {networkOf(network).short}</span>}
    </span>
  );
}
