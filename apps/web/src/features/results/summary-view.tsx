import { CheckIcon, FileIcon, ShieldCheckIcon } from 'lucide-react';
import type { AnswerPayload, Block, FormDocument } from '@mitome/form-schema';
import { cn } from '@mitome/ui/lib/utils';
import { summarize, type Summary } from './summarize';

const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

function Bar({ label, count, of, top }: { label: string; count: number; of: number; top?: boolean }) {
  const p = pct(count, of);
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate">{label}</span>
        <span className="shrink-0 text-muted-foreground tabular-nums">
          {p}% <span className="text-subtle-foreground">· {count}</span>
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className={cn('h-full rounded-full transition-[width] duration-500', top ? 'bg-foreground' : 'bg-foreground/35')} style={{ width: `${p}%` }} />
      </div>
    </div>
  );
}

function Body({ s, total }: { s: Summary; total: number }) {
  switch (s.kind) {
    case 'choices': {
      const max = Math.max(0, ...s.options.map((o) => o.count));
      // For multiple choice, the share is of people who answered, so bars can add up past 100%.
      return (
        <div className="space-y-3">
          {s.options.map((o) => (
            <Bar key={o.id} label={o.label} count={o.count} of={s.answered} top={o.count === max && max > 0} />
          ))}
        </div>
      );
    }
    case 'scale': {
      const max = Math.max(1, ...s.counts);
      return (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-x-8 gap-y-2">
            {s.nps !== null && <Stat label="Net Promoter Score" value={s.nps > 0 ? `+${s.nps}` : String(s.nps)} />}
            {s.average !== null && <Stat label="Average" value={s.average.toFixed(1)} />}
          </div>
          <div className="flex h-28 items-end gap-1.5">
            {s.counts.map((c, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1.5">
                <span className="text-xs text-muted-foreground tabular-nums">{c || ''}</span>
                <div className="w-full rounded-t bg-foreground/80" style={{ height: `${(c / max) * 72}px`, minHeight: c ? 3 : 0 }} />
                <span className="text-xs text-muted-foreground tabular-nums">{s.from + i}</span>
              </div>
            ))}
          </div>
        </div>
      );
    }
    case 'yes_no':
      return (
        <div className="space-y-3">
          <Bar label="Yes" count={s.yes} of={s.answered} top={s.yes >= s.no} />
          <Bar label="No" count={s.no} of={s.answered} top={s.no > s.yes} />
        </div>
      );
    case 'numbers':
      return (
        <div className="flex flex-wrap gap-x-8 gap-y-2">
          <Stat label="Average" value={s.average === null ? '–' : s.average.toLocaleString(undefined, { maximumFractionDigits: 2 })} />
          <Stat label="Lowest" value={s.min === null ? '–' : s.min.toLocaleString()} />
          <Stat label="Highest" value={s.max === null ? '–' : s.max.toLocaleString()} />
        </div>
      );
    case 'texts':
      return s.latest.length ? (
        <ul className="divide-y rounded-lg border">
          {s.latest.map((t, i) => (
            <li key={i} className="line-clamp-3 px-3 py-2 text-sm whitespace-pre-line">
              {t}
            </li>
          ))}
        </ul>
      ) : null;
    case 'files':
      return (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <FileIcon className="size-4" />
          {s.answered} file{s.answered === 1 ? '' : 's'}, encrypted. Open them from each response.
        </p>
      );
    case 'consent':
      return <Bar label="Agreed" count={s.agreed} of={total} top />;
    case 'check':
      return (
        <p className="flex items-center gap-2 text-sm">
          <ShieldCheckIcon className="size-4 text-verified" />
          All {s.passed} passed. Midnight only records answers with a valid pass.
        </p>
      );
  }
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-2xl font-title tracking-tight tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

export function SummaryView({ doc, payloads }: { doc: FormDocument; payloads: AnswerPayload[] }) {
  const total = payloads.length;
  const blocks = doc.blocks.filter((b): b is Exclude<Block, { type: 'statement' }> => b.type !== 'statement');
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      {blocks.map((b, i) => {
        const s = summarize(b, payloads);
        if (!s) return null;
        const answered = s.kind === 'check' ? s.passed : s.answered;
        return (
          <section key={b.id} className="space-y-4 rounded-xl border bg-background p-5">
            <header className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground tabular-nums">
                  {i + 1} · {b.type === 'verification' ? 'Check' : 'Question'}
                </p>
                <h3 className="font-medium text-pretty">{b.title}</h3>
              </div>
              <p className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground tabular-nums">
                {answered === total && total > 0 && <CheckIcon className="size-3.5" />}
                {answered} of {total} answered
              </p>
            </header>
            <Body s={s} total={total} />
          </section>
        );
      })}
    </div>
  );
}
