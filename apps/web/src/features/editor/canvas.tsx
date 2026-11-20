import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { ArrowRightIcon, CalendarIcon, CheckIcon, PlusIcon, ShieldCheckIcon, StarIcon, UploadIcon, XIcon } from 'lucide-react';
import { countryName, type Block, type Check, type FormDocument, type Theme } from '@mitome/form-schema';
import { cn } from '@mitome/ui/lib/utils';
import { newBlockId, specOf } from './blocks';
import type { Selection } from './block-list';

const RADIUS: Record<Theme['radius'], string> = { none: '0px', small: '4px', medium: '8px', large: '14px', full: '999px' };

/** The form's own colours, so the canvas looks like the page people will see. */
export function themeStyle(theme: Theme): CSSProperties {
  return {
    '--form-bg': theme.colors.background,
    '--form-text': theme.colors.text,
    '--form-accent': theme.colors.accent,
    '--form-button-text': theme.colors.buttonText,
    '--form-radius': RADIUS[theme.radius],
    background: theme.colors.background,
    color: theme.colors.text,
  } as CSSProperties;
}

/** A textarea that grows with its text and looks like the text it edits. */
function Editable({ value, onChange, placeholder, className, label }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string; label: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      aria-label={label}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={cn('w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-current placeholder:opacity-35', className)}
    />
  );
}

interface Props {
  doc: FormDocument;
  selection: Selection;
  update: (change: (d: FormDocument) => FormDocument) => void;
}

export function Canvas({ doc, selection, update }: Props) {
  const setBlock = (id: string, patch: Partial<Block>) =>
    update((d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === id ? ({ ...b, ...patch } as Block) : b)) }));

  let body: React.ReactNode = null;
  if (selection.kind === 'welcome' && doc.welcome) {
    const w = doc.welcome;
    const setWelcome = (patch: Partial<typeof w>) => update((d) => ({ ...d, welcome: { ...w, ...patch } }));
    body = (
      <div className="space-y-4">
        <Editable label="Welcome title" value={w.title} onChange={(title) => setWelcome({ title })} placeholder="Say hello" className="text-[32px] leading-tight font-title tracking-tight" />
        <Editable label="Welcome text" value={w.description ?? ''} onChange={(description) => setWelcome({ description })} placeholder="What this form is for (optional)" className="text-lg opacity-70" />
        <FormButton>{w.buttonLabel}</FormButton>
      </div>
    );
  } else if (selection.kind === 'ending') {
    const e = doc.endings.find((x) => x.id === selection.id);
    if (e?.type === 'thank_you') {
      const setEnding = (patch: Partial<typeof e>) => update((d) => ({ ...d, endings: d.endings.map((x) => (x.id === e.id ? ({ ...x, ...patch } as typeof x) : x)) }));
      body = (
        <div className="space-y-4">
          <span className="flex size-10 items-center justify-center rounded-full bg-[var(--form-accent)] text-[var(--form-button-text)]">
            <CheckIcon className="size-5" />
          </span>
          <Editable label="Ending title" value={e.title} onChange={(title) => setEnding({ title })} placeholder="Thanks!" className="text-[28px] leading-tight font-title tracking-tight" />
          <Editable label="Ending text" value={e.description ?? ''} onChange={(description) => setEnding({ description })} placeholder="Anything else to say (optional)" className="text-lg opacity-70" />
          <p className="text-sm opacity-50">People also see their receipt here: proof their answer is recorded on Midnight.</p>
        </div>
      );
    } else if (e) {
      body = <p className="text-lg opacity-70">People go straight to {e.url} after answering.</p>;
    }
  } else if (selection.kind === 'block') {
    const index = doc.blocks.findIndex((b) => b.id === selection.id);
    const b = doc.blocks[index];
    if (b) {
      body = (
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <span className="mt-2.5 flex shrink-0 items-center gap-1 text-sm text-[var(--form-accent)] tabular-nums">
              {index + 1}
              <ArrowRightIcon className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1 space-y-2">
              <Editable
                label="Question"
                value={b.title}
                onChange={(title) => setBlock(b.id, { title })}
                placeholder={specOf(b).label}
                className="text-2xl leading-snug font-title tracking-tight"
              />
              <Editable
                label="Description"
                value={b.description ?? ''}
                onChange={(description) => setBlock(b.id, { description: description || undefined })}
                placeholder="Description (optional)"
                className="text-base opacity-70"
              />
            </div>
          </div>
          <div className="pt-4 pl-8">
            <Answer block={b} setBlock={(patch) => setBlock(b.id, patch)} />
          </div>
        </div>
      );
    }
  }

  return (
    <div className="flex h-full items-center justify-center overflow-y-auto p-6 md:p-12" style={themeStyle(doc.theme)}>
      <div className="w-full max-w-[640px]">{body}</div>
    </div>
  );
}

function FormButton({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex h-11 items-center gap-2 rounded-[var(--form-radius)] bg-[var(--form-accent)] px-5 text-[15px] font-medium text-[var(--form-button-text)]">
      {children}
    </span>
  );
}

const field = 'h-12 w-full border-b border-current/30 text-xl opacity-50';

/** How the answer area looks, with choices and statements edited in place. */
function Answer({ block: b, setBlock }: { block: Block; setBlock: (patch: Partial<Block>) => void }) {
  switch (b.type) {
    case 'short_text':
    case 'email':
    case 'phone':
    case 'url':
    case 'number':
      return <div className={field}>{({ short_text: 'Type your answer here…', email: 'name@example.com', phone: '+44 7700 900000', url: 'https://', number: '0' } as const)[b.type]}</div>;
    case 'long_text':
      return <div className={cn(field, 'h-24')}>Type your answer here…</div>;
    case 'single_choice':
    case 'multiple_choice':
    case 'dropdown':
      return (
        <div className="max-w-sm space-y-2">
          {b.choices.map((c, i) => (
            <div key={c.id} className="group/choice flex items-center gap-2 rounded-[var(--form-radius)] border border-current/20 bg-current/[0.03] px-3 py-2">
              <span className="flex size-6 shrink-0 items-center justify-center rounded border border-current/30 text-xs font-medium">{String.fromCharCode(65 + i)}</span>
              <input
                aria-label={`Choice ${i + 1}`}
                value={c.label}
                onChange={(e) => setBlock({ choices: b.choices.map((x) => (x.id === c.id ? { ...x, label: e.target.value } : x)) })}
                className="min-w-0 flex-1 bg-transparent outline-none"
              />
              {b.choices.length > 1 && (
                <button
                  aria-label={`Remove ${c.label}`}
                  onClick={() => setBlock({ choices: b.choices.filter((x) => x.id !== c.id) })}
                  className="opacity-0 transition-opacity group-hover/choice:opacity-60 hover:opacity-100"
                >
                  <XIcon className="size-4" />
                </button>
              )}
            </div>
          ))}
          <button
            onClick={() => setBlock({ choices: [...b.choices, { id: newBlockId('c'), label: `Choice ${b.choices.length + 1}` }] })}
            className="flex items-center gap-1.5 px-1 text-sm opacity-60 hover:opacity-100"
          >
            <PlusIcon className="size-4" />
            Add choice
          </button>
        </div>
      );
    case 'yes_no':
      return (
        <div className="flex gap-2">
          {['Yes', 'No'].map((x, i) => (
            <span key={x} className="flex items-center gap-2 rounded-[var(--form-radius)] border border-current/20 px-4 py-2">
              <span className="flex size-6 items-center justify-center rounded border border-current/30 text-xs font-medium">{i === 0 ? 'Y' : 'N'}</span>
              {x}
            </span>
          ))}
        </div>
      );
    case 'rating':
      return (
        <div className="flex gap-2">
          {Array.from({ length: b.steps }, (_, i) => (
            <StarIcon key={i} className="size-9 opacity-40" strokeWidth={1.5} />
          ))}
        </div>
      );
    case 'opinion_scale':
      return (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: b.to - b.from + 1 }, (_, i) => (
              <span key={i} className="flex size-10 items-center justify-center rounded-[var(--form-radius)] border border-current/20 text-sm">
                {b.from + i}
              </span>
            ))}
          </div>
          <div className="flex justify-between text-sm opacity-60">
            <span>{b.labels.start}</span>
            <span>{b.labels.end}</span>
          </div>
        </div>
      );
    case 'date':
      return (
        <div className="flex items-center gap-3 text-xl opacity-50">
          <CalendarIcon className="size-5" />
          {b.format === 'MDY' ? 'MM / DD / YYYY' : b.format === 'YMD' ? 'YYYY / MM / DD' : 'DD / MM / YYYY'}
        </div>
      );
    case 'file_upload':
      return (
        <div className="flex flex-col items-center gap-2 rounded-[var(--form-radius)] border border-dashed border-current/30 px-6 py-10 text-center opacity-70">
          <UploadIcon className="size-6" />
          <span>Choose a file or drag it here</span>
          <span className="text-xs opacity-70">Encrypted in your browser before it’s sent</span>
        </div>
      );
    case 'consent':
      return (
        <label className="flex items-start gap-3">
          <span className="mt-0.5 size-5 shrink-0 rounded border border-current/40" />
          <Editable label="Consent statement" value={b.statement} onChange={(statement) => setBlock({ statement })} placeholder="I agree to…" className="text-base" />
        </label>
      );
    case 'statement':
      return <FormButton>{b.buttonLabel || 'Continue'}</FormButton>;
    case 'verification':
      return <CheckPreview check={b.check} />;
  }
}

const SHARED: Record<Check['kind'], (c: Check) => { shared: string; kept: string; action: string }> = {
  age: (c) => ({ shared: `You are ${(c as { minAge: number }).minAge} or older`, kept: 'Your date of birth, name and document', action: 'Verify with ZKPassport' }),
  country: (c) => {
    const cc = c as { mode: 'allow' | 'block'; countries: string[] };
    const names = cc.countries.slice(0, 3).map((x) => countryName(x)).join(', ') + (cc.countries.length > 3 ? ` and ${cc.countries.length - 3} more` : '');
    return { shared: cc.mode === 'allow' ? `You are from ${names}` : `You are not from ${names}`, kept: 'Your nationality, name and document', action: 'Verify with ZKPassport' };
  },
  person: () => ({ shared: 'You are a real person, answering once', kept: 'Who you are', action: 'Verify with ZKPassport' }),
  identity: () => ({ shared: 'Your document is valid and you passed the checks', kept: 'Your name, document number and photo', action: 'Verify with ZKPassport' }),
  email: (c) => {
    const e = c as { mode: string; domains?: string[]; list?: { name: string } };
    return { shared: e.mode === 'domain' ? `Your email is at ${e.domains?.join(', ') || '…'}` : `Your email is on "${e.list?.name ?? '…'}"`, kept: 'Your email address', action: 'Send me a code' };
  },
  account: (c) => ({ shared: `You have a ${(c as { providers: string[] }).providers.map((p) => (p === 'x' ? 'X' : p[0]!.toUpperCase() + p.slice(1))).join(' or ')} account`, kept: 'Which account it is', action: 'Connect account' }),
  token: (c) => ({ shared: `You hold ${(c as { label: string }).label}`, kept: 'Your wallet address and balance', action: 'Connect wallet' }),
  wallet: (c) => ({ shared: `Your wallet is on "${(c as { list?: { name: string } }).list?.name ?? '…'}"`, kept: 'Which wallet it is', action: 'Connect wallet' }),
};

function CheckPreview({ check }: { check: Check }) {
  const s = SHARED[check.kind](check);
  return (
    <div className="max-w-md space-y-4">
      <div className="space-y-2 rounded-[var(--form-radius)] border border-current/15 p-4 text-sm">
        <p className="flex items-start gap-2">
          <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-[#0070f3]" />
          <span>
            <span className="opacity-60">The form learns: </span>
            {s.shared}
          </span>
        </p>
        <p className="flex items-start gap-2 opacity-60">
          <XIcon className="mt-0.5 size-4 shrink-0" />
          <span>Never shared: {s.kept}</span>
        </p>
      </div>
      <FormButton>{s.action}</FormButton>
    </div>
  );
}
