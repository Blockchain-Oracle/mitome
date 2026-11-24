import { useLayoutEffect, useRef } from 'react';
import { ArrowRightIcon, CalendarIcon, CheckIcon, MapPinIcon, PencilIcon, PlusIcon, StarIcon, UploadIcon, XIcon } from 'lucide-react';
import type { Block, FormDocument } from '@mitome/form-schema';
import { cn } from '@mitome/ui/lib/utils';
import { themeStyle } from '@/features/respond/theme';
import { CheckFacts, checkCopy } from '@/features/respond/check-copy';
import { newBlockId, specOf } from './blocks';
import { eventWhen } from '@/features/tickets/event';
import type { Selection } from './block-list';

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
      className={cn(
        // Looks like the text it edits, but shows it's editable: a dashed outline on hover, a solid one while typing.
        '-mx-2 w-[calc(100%+1rem)] cursor-text resize-none overflow-hidden rounded-md bg-transparent px-2 outline-1 -outline-offset-1 outline-transparent transition-[outline-color] duration-150 placeholder:text-current placeholder:opacity-35 hover:outline-dashed hover:outline-current/25 focus:outline-solid focus:outline-current/40',
        className,
      )}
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
        {doc.theme.coverImageUrl && <img src={doc.theme.coverImageUrl} alt="" title="Change the cover in Theme" className="aspect-[12/5] w-full rounded-[var(--form-radius)] object-cover" />}
        <Editable label="Welcome title" value={w.title} onChange={(title) => setWelcome({ title })} placeholder="Say hello" className="text-[32px] leading-tight font-title tracking-tight" />
        {doc.settings.event && (
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-base" title="Change the date and place in Settings">
            <span className="flex items-center gap-2">
              <CalendarIcon className="size-4 opacity-60" />
              {eventWhen(doc.settings.event)}
            </span>
            <span className={cn('flex items-center gap-2', !doc.settings.event.place && 'opacity-50')}>
              <MapPinIcon className="size-4 opacity-60" />
              {doc.settings.event.place || 'Add the place in Settings'}
            </span>
          </p>
        )}
        <Editable label="Welcome text" value={w.description ?? ''} onChange={(description) => setWelcome({ description })} placeholder="What this form is for (optional)" className="text-lg opacity-70" />
        <EditableButton label={w.buttonLabel} onChange={(buttonLabel) => setWelcome({ buttonLabel })} />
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
              {'mediaUrl' in b && b.mediaUrl && (
                <div className="pt-2">
                  {/\.(mp4|webm)(\?|$)/i.test(b.mediaUrl) ? (
                    <video src={b.mediaUrl} controls className="max-h-60 w-full rounded-[var(--form-radius)] object-cover" />
                  ) : (
                    <img src={b.mediaUrl} alt="" className="max-h-60 rounded-[var(--form-radius)] object-cover" />
                  )}
                </div>
              )}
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
    <div className="flex h-full flex-col overflow-y-auto" style={themeStyle(doc.theme)}>
      {/* In the flow, not over it: the hint never covers the form's own text. */}
      <p className="mx-auto mt-3 flex shrink-0 items-center gap-1.5 rounded-sm bg-[color-mix(in_oklab,currentColor_6%,transparent)] px-2 py-1 text-xs whitespace-nowrap opacity-60 select-none">
        <PencilIcon className="size-3" /> Click any text to change it
      </p>
      <div className="flex flex-1 items-center justify-center px-6 py-8 md:px-12">
        <div className="w-full max-w-[640px]">{body}</div>
      </div>
    </div>
  );
}

/** The welcome screen's start button, with its label edited in place. */
function EditableButton({ label, onChange, placeholder = 'Start' }: { label: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <span className="inline-flex h-11 items-center gap-2 rounded-[var(--form-radius)] bg-[var(--form-accent)] px-3 text-[15px] font-medium text-[var(--form-button-text)] outline-2 outline-offset-2 outline-transparent transition-[outline-color] hover:outline-dashed hover:outline-[var(--form-accent)]/50 focus-within:outline-solid focus-within:outline-[var(--form-accent)]/60">
      <input
        aria-label="Button label"
        value={label}
        maxLength={40}
        onChange={(e) => onChange(e.target.value)}
        size={Math.max(label.length, 6)}
        className="cursor-text bg-transparent px-2 text-center outline-none placeholder:text-current/60"
        placeholder={placeholder}
      />
    </span>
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
      return <EditableButton label={b.buttonLabel ?? ''} placeholder="Continue" onChange={(buttonLabel) => setBlock({ buttonLabel: buttonLabel || undefined } as Partial<Block>)} />;
    case 'verification':
      return (
        <div className="max-w-md space-y-4">
          <CheckFacts check={b.check} />
          <FormButton>{checkCopy(b.check).action}</FormButton>
        </div>
      );
  }
}
