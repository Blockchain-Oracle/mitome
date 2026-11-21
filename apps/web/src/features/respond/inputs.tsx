// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The answer inputs, drawn in the form owner's theme (CSS variables from
// theme.ts). Keyboard first, like the best form tools: letters pick choices,
// Y/N answers yes/no, digits pick a rating or a score, Enter moves on.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { CheckIcon, ChevronDownIcon, FileIcon, HeartIcon, StarIcon, ThumbsUpIcon, UploadIcon, XIcon } from 'lucide-react';
import { LIMITS, OTHER_CHOICE_ID, type AnswerValue, type Block, type Question, type Settings } from '@mitome/form-schema';
import { cn } from '@mitome/ui/lib/utils';

export interface InputProps<Q extends Question = Question> {
  block: Q;
  value: AnswerValue | undefined;
  onChange: (v: AnswerValue | undefined) => void;
  /** The current screen: keyboard shortcuts and focus apply. */
  active: boolean;
  /** One-per-screen layout: picking an answer moves on by itself. */
  onPicked?: () => void;
  strings: Settings['strings'];
  other?: string;
  onOther?: (text: string) => void;
  file?: File;
  onFile?: (f: File | undefined) => void;
}

const isTyping = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
};

/** Window-level keys while this block is on screen (never while typing). */
function useKeys(active: boolean, onKey: (key: string, e: KeyboardEvent) => void) {
  const handler = useRef(onKey);
  handler.current = onKey;
  useEffect(() => {
    if (!active) return;
    const listener = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e)) return;
      handler.current(e.key, e);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [active]);
}

const PICK_DELAY_MS = 320;
/** Moves on shortly after a pick, using the latest `onPicked` (which sees the new answer). */
const usePicked = (onPicked?: () => void) => {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(onPicked);
  latest.current = onPicked;
  useEffect(() => () => clearTimeout(timer.current), []);
  return () => {
    clearTimeout(timer.current);
    if (latest.current) timer.current = setTimeout(() => latest.current?.(), PICK_DELAY_MS);
  };
};

const field =
  'w-full border-0 border-b border-current/25 bg-transparent pb-2 text-2xl text-current outline-none transition-colors placeholder:text-current placeholder:opacity-30 focus:border-[var(--form-accent)] md:text-[28px]';

// --- Text ----------------------------------------------------------------------

export function TextInput({ block, value, onChange, active }: InputProps) {
  const ref = useRef<HTMLInputElement>(null);
  // Numbers keep what was typed ("1.0" mid-typing) and report the number when complete.
  const [text, setText] = useState(value === undefined ? '' : String(value));
  useEffect(() => {
    if (active) ref.current?.focus({ preventScroll: true });
  }, [active]);
  const kind = block.type;
  const attrs =
    kind === 'email'
      ? { type: 'email', inputMode: 'email' as const, autoComplete: 'email', placeholder: block.placeholder || 'name@example.com' }
      : kind === 'phone'
        ? { type: 'tel', inputMode: 'tel' as const, autoComplete: 'tel', placeholder: '+44 7700 900000' }
        : kind === 'url'
          ? { type: 'url', inputMode: 'url' as const, autoComplete: 'url', placeholder: block.placeholder || 'https://' }
          : kind === 'number'
            ? { type: 'text', inputMode: 'decimal' as const, autoComplete: 'off', placeholder: 'Type a number' }
            : { type: 'text', autoComplete: 'off', placeholder: (block as { placeholder?: string }).placeholder || 'Type your answer here…' };
  return (
    <input
      ref={ref}
      {...attrs}
      aria-label={block.title}
      value={text}
      maxLength={kind === 'short_text' ? (block.maxLength ?? LIMITS.shortTextLength) : 500}
      onChange={(e) => {
        const v = e.target.value;
        setText(v);
        if (kind === 'number') {
          const t = v.trim().replace(',', '.');
          onChange(t === '' ? undefined : /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : t);
        } else onChange(v === '' ? undefined : v);
      }}
      className={field}
    />
  );
}

export function LongTextInput({ block, value, onChange, active }: InputProps<Extract<Question, { type: 'long_text' }>>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${Math.min(el.scrollHeight, 320)}px`;
  }, [value]);
  useEffect(() => {
    if (active) ref.current?.focus({ preventScroll: true });
  }, [active]);
  return (
    <div className="space-y-2">
      <textarea
        ref={ref}
        rows={1}
        aria-label={block.title}
        value={typeof value === 'string' ? value : ''}
        maxLength={block.maxLength ?? LIMITS.longTextLength}
        placeholder={block.placeholder || 'Type your answer here…'}
        onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
        className={cn(field, 'resize-none text-xl md:text-2xl')}
      />
      <p className="text-xs opacity-50">
        <strong className="font-medium">Shift ⇧ + Enter ↵</strong> for a new line
      </p>
    </div>
  );
}

// --- Choices -------------------------------------------------------------------

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function Key({ children, on }: { children: React.ReactNode; on?: boolean }) {
  return (
    <span
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded border text-xs font-medium tabular-nums transition-colors',
        on ? 'border-[var(--form-accent)] bg-[var(--form-accent)] text-[var(--form-button-text)]' : 'border-current/30 bg-[var(--form-bg)]',
      )}
    >
      {children}
    </span>
  );
}

function Choice({ label, letter, on, onClick, multiple }: { label: React.ReactNode; letter: string; on: boolean; onClick: () => void; multiple?: boolean }) {
  return (
    <button
      type="button"
      role={multiple ? 'checkbox' : 'radio'}
      aria-checked={on}
      onClick={onClick}
      className={cn(
        'group/choice flex w-full items-center gap-3 rounded-[var(--form-radius)] border px-3 py-2.5 text-left text-[17px] transition-[background-color,border-color] duration-150',
        on ? 'border-[var(--form-accent)] bg-[color-mix(in_srgb,var(--form-accent)_10%,transparent)]' : 'border-current/20 bg-current/[0.03] hover:bg-current/[0.07]',
      )}
    >
      <Key on={on}>{letter}</Key>
      <span className="min-w-0 flex-1">{label}</span>
      <CheckIcon className={cn('size-5 shrink-0 text-[var(--form-accent)] transition-opacity', on ? 'opacity-100' : 'opacity-0')} />
    </button>
  );
}

/** A stable shuffle per page view, so choices don't jump while answering. */
function useShuffled<T>(items: T[], shuffle: boolean): T[] {
  return useMemo(() => {
    if (!shuffle) return items;
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length, shuffle]);
}

export function ChoiceInput({ block, value, onChange, active, onPicked, strings, other, onOther }: InputProps<Extract<Question, { type: 'single_choice' | 'multiple_choice' }>>) {
  const multiple = block.type === 'multiple_choice';
  const choices = useShuffled(block.choices, block.shuffle);
  const options = [...choices.map((c) => ({ id: c.id, label: c.label })), ...(block.allowOther ? [{ id: OTHER_CHOICE_ID, label: strings.otherChoice }] : [])];
  const selected = new Set(Array.isArray(value) ? value : typeof value === 'string' ? [value] : []);
  const picked = usePicked(onPicked);
  const otherRef = useRef<HTMLInputElement>(null);

  const toggle = (id: string) => {
    if (multiple) {
      const next = new Set(selected);
      if (next.has(id)) next.delete(id);
      else {
        if (block.maxSelected !== undefined && next.size >= block.maxSelected && block.maxSelected === 1) next.clear();
        next.add(id);
      }
      onChange(next.size ? options.map((o) => o.id).filter((x) => next.has(x)) : undefined);
    } else {
      const on = selected.has(id);
      onChange(on ? undefined : id);
      if (!on && id !== OTHER_CHOICE_ID) picked();
    }
    if (id === OTHER_CHOICE_ID && !selected.has(id)) setTimeout(() => otherRef.current?.focus(), 0);
  };
  useKeys(active, (key) => {
    const i = LETTERS.indexOf(key.toUpperCase());
    if (key.length === 1 && i >= 0 && i < options.length) toggle(options[i]!.id);
  });

  return (
    <div className="max-w-md space-y-2" role={multiple ? 'group' : 'radiogroup'} aria-label={block.title}>
      {multiple && (block.minSelected || block.maxSelected) ? (
        <p className="pb-1 text-sm opacity-60">
          {block.minSelected && block.maxSelected
            ? block.minSelected === block.maxSelected
              ? `Choose ${block.minSelected}`
              : `Choose ${block.minSelected} to ${block.maxSelected}`
            : block.minSelected
              ? `Choose at least ${block.minSelected}`
              : `Choose up to ${block.maxSelected}`}
        </p>
      ) : multiple ? (
        <p className="pb-1 text-sm opacity-60">Choose as many as you like</p>
      ) : null}
      {options.map((o, i) => (
        <Choice key={o.id} label={o.label} letter={LETTERS[i] ?? '·'} on={selected.has(o.id)} onClick={() => toggle(o.id)} multiple={multiple} />
      ))}
      {selected.has(OTHER_CHOICE_ID) && (
        <input
          ref={otherRef}
          aria-label={`${strings.otherChoice}: your answer`}
          value={other ?? ''}
          maxLength={LIMITS.shortTextLength}
          placeholder="Type your answer…"
          onChange={(e) => onOther?.(e.target.value)}
          className={cn(field, 'mt-2 text-lg md:text-xl')}
        />
      )}
    </div>
  );
}

export function DropdownInput({ block, value, onChange, active, onPicked }: InputProps<Extract<Question, { type: 'dropdown' }>>) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const listId = useId();
  const chosen = block.choices.find((c) => c.id === value);
  const shown = block.choices.filter((c) => c.label.toLowerCase().includes(query.trim().toLowerCase()));
  const ref = useRef<HTMLInputElement>(null);
  const picked = usePicked(onPicked);
  useEffect(() => {
    if (active && !chosen) ref.current?.focus({ preventScroll: true });
  }, [active, chosen]);

  const choose = (id: string) => {
    onChange(id);
    setQuery('');
    setOpen(false);
    picked();
  };
  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === 'ArrowDown') (e.preventDefault(), setOpen(true), setHighlight((h) => Math.min(h + 1, shown.length - 1)));
    else if (e.key === 'ArrowUp') (e.preventDefault(), setHighlight((h) => Math.max(h - 1, 0)));
    else if (e.key === 'Enter' && open && shown[highlight]) (e.preventDefault(), e.stopPropagation(), choose(shown[highlight]!.id));
    else if (e.key === 'Escape') setOpen(false);
  };

  return (
    <div className="relative max-w-md">
      <div className="relative">
        <input
          ref={ref}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-label={block.title}
          value={open ? query : (chosen?.label ?? query)}
          placeholder="Type or select an option"
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => (setQuery(e.target.value), setOpen(true), setHighlight(0))}
          onKeyDown={onKeyDown}
          className={cn(field, 'pr-10 text-xl md:text-2xl')}
        />
        {chosen ? (
          <button type="button" aria-label="Clear" onClick={() => (onChange(undefined), ref.current?.focus())} className="absolute top-1 right-0 p-1 opacity-60 hover:opacity-100">
            <XIcon className="size-5" />
          </button>
        ) : (
          <ChevronDownIcon className="pointer-events-none absolute top-1.5 right-1 size-5 opacity-60" />
        )}
      </div>
      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-10 mt-2 max-h-64 w-full overflow-y-auto rounded-[var(--form-radius)] border border-current/15 bg-[var(--form-bg)] p-1 shadow-lg"
        >
          {shown.length === 0 && <li className="px-3 py-2 text-sm opacity-60">No match</li>}
          {shown.map((c, i) => (
            <li
              key={c.id}
              role="option"
              aria-selected={c.id === value}
              onMouseDown={(e) => (e.preventDefault(), choose(c.id))}
              onMouseEnter={() => setHighlight(i)}
              className={cn('cursor-pointer rounded-[calc(var(--form-radius)*0.6)] px-3 py-2 text-[16px]', i === highlight && 'bg-current/[0.08]', c.id === value && 'font-medium')}
            >
              {c.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function YesNoInput({ block, value, onChange, active, onPicked }: InputProps) {
  const picked = usePicked(onPicked);
  const set = (v: boolean) => {
    const on = value === v;
    onChange(on ? undefined : v);
    if (!on) picked();
  };
  useKeys(active, (key) => {
    if (key.toLowerCase() === 'y') set(true);
    if (key.toLowerCase() === 'n') set(false);
  });
  return (
    <div className="flex max-w-xs flex-col gap-2 sm:flex-row" role="radiogroup" aria-label={block.title}>
      <Choice label="Yes" letter="Y" on={value === true} onClick={() => set(true)} />
      <Choice label="No" letter="N" on={value === false} onClick={() => set(false)} />
    </div>
  );
}

// --- Scales --------------------------------------------------------------------

export function RatingInput({ block, value, onChange, active, onPicked }: InputProps<Extract<Question, { type: 'rating' }>>) {
  const [hover, setHover] = useState<number | null>(null);
  const picked = usePicked(onPicked);
  const current = typeof value === 'number' ? value : 0;
  const set = (n: number) => {
    onChange(n === current ? undefined : n);
    if (n !== current) picked();
  };
  useKeys(active, (key) => {
    const n = Number(key);
    if (/^\d$/.test(key) && n >= 1 && n <= block.steps) set(n);
  });
  const Icon = block.shape === 'heart' ? HeartIcon : block.shape === 'thumb' ? ThumbsUpIcon : StarIcon;
  const lit = hover ?? current;
  return (
    <div className="flex flex-wrap gap-1 sm:gap-2" role="radiogroup" aria-label={block.title} onMouseLeave={() => setHover(null)}>
      {Array.from({ length: block.steps }, (_, i) => i + 1).map((n) =>
        block.shape === 'number' ? (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={current === n}
            aria-label={`${n} of ${block.steps}`}
            onClick={() => set(n)}
            onMouseEnter={() => setHover(n)}
            className={cn(
              'flex size-12 items-center justify-center rounded-[var(--form-radius)] border text-lg tabular-nums transition-colors',
              n <= lit ? 'border-[var(--form-accent)] bg-[var(--form-accent)] text-[var(--form-button-text)]' : 'border-current/20 hover:bg-current/[0.06]',
            )}
          >
            {n}
          </button>
        ) : (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={current === n}
            aria-label={`${n} of ${block.steps}`}
            onClick={() => set(n)}
            onMouseEnter={() => setHover(n)}
            className="group/star flex flex-col items-center gap-1 p-1"
          >
            <Icon
              strokeWidth={1.5}
              className={cn('size-10 transition-[transform,color,fill] duration-150 sm:size-12', n <= lit ? 'scale-105 fill-[var(--form-accent)] text-[var(--form-accent)]' : 'opacity-40')}
            />
            <span className="text-xs tabular-nums opacity-50">{n}</span>
          </button>
        ),
      )}
    </div>
  );
}

export function ScaleInput({ block, value, onChange, active, onPicked }: InputProps<Extract<Question, { type: 'opinion_scale' }>>) {
  const picked = usePicked(onPicked);
  const steps = Array.from({ length: block.to - block.from + 1 }, (_, i) => block.from + i);
  const set = (n: number) => {
    onChange(value === n ? undefined : n);
    if (value !== n) picked();
  };
  useKeys(active, (key) => {
    if (/^\d$/.test(key) && steps.includes(Number(key))) set(Number(key));
  });
  return (
    <div className="space-y-2">
      <div className="flex gap-1 sm:gap-1.5" role="radiogroup" aria-label={block.title}>
        {steps.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            onClick={() => set(n)}
            className={cn(
              'flex h-12 min-w-0 flex-1 items-center justify-center rounded-[var(--form-radius)] border text-base tabular-nums transition-colors sm:h-14 sm:text-lg',
              value === n ? 'border-[var(--form-accent)] bg-[var(--form-accent)] text-[var(--form-button-text)]' : 'border-current/20 bg-current/[0.03] hover:bg-current/[0.08]',
            )}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 text-sm opacity-60">
        <span>{block.labels.start}</span>
        <span className="text-center">{block.labels.middle}</span>
        <span className="text-right">{block.labels.end}</span>
      </div>
    </div>
  );
}

// --- Date ----------------------------------------------------------------------

export function DateInput({ block, value, onChange, active }: InputProps<Extract<Question, { type: 'date' }>>) {
  const [y0, m0, d0] = typeof value === 'string' ? value.split('-') : ['', '', ''];
  const [parts, setParts] = useState({ d: d0 ?? '', m: m0 ?? '', y: y0 ?? '' });
  const refs = { d: useRef<HTMLInputElement>(null), m: useRef<HTMLInputElement>(null), y: useRef<HTMLInputElement>(null) };
  const order = (block.format === 'MDY' ? ['m', 'd', 'y'] : block.format === 'YMD' ? ['y', 'm', 'd'] : ['d', 'm', 'y']) as ('d' | 'm' | 'y')[];
  const labels = { d: 'Day', m: 'Month', y: 'Year' };
  const size = { d: 2, m: 2, y: 4 };
  useEffect(() => {
    if (active) refs[order[0]!].current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const update = (key: 'd' | 'm' | 'y', raw: string) => {
    const v = raw.replace(/\D/g, '').slice(0, size[key]);
    const next = { ...parts, [key]: v };
    setParts(next);
    if (next.d && next.m && next.y.length === 4) onChange(`${next.y}-${next.m.padStart(2, '0')}-${next.d.padStart(2, '0')}`);
    else onChange(next.d || next.m || next.y ? 'incomplete' : undefined);
    const i = order.indexOf(key);
    if (v.length === size[key] && order[i + 1]) refs[order[i + 1]!].current?.focus();
  };

  return (
    <div className="flex items-end gap-3" role="group" aria-label={block.title}>
      {order.map((k, i) => (
        <div key={k} className="flex items-end gap-3">
          {i > 0 && <span className="pb-2 text-2xl opacity-30">/</span>}
          <label className="flex flex-col gap-1">
            <span className="text-xs opacity-60">{labels[k]}</span>
            <input
              ref={refs[k]}
              inputMode="numeric"
              autoComplete="off"
              value={parts[k]}
              placeholder={k === 'y' ? 'YYYY' : k === 'm' ? 'MM' : 'DD'}
              onChange={(e) => update(k, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Backspace' && parts[k] === '' && i > 0) refs[order[i - 1]!].current?.focus();
              }}
              className={cn(field, k === 'y' ? 'w-[4.5ch]' : 'w-[2.5ch]', 'text-center tabular-nums')}
            />
          </label>
        </div>
      ))}
    </div>
  );
}

// --- File ----------------------------------------------------------------------

const formatBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export function FileInput({ block, file, onFile }: InputProps<Extract<Question, { type: 'file_upload' }>>) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  if (file)
    return (
      <div className="flex max-w-md items-center gap-3 rounded-[var(--form-radius)] border border-current/20 bg-current/[0.03] px-4 py-3">
        <FileIcon className="size-5 shrink-0 opacity-70" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-medium">{file.name}</p>
          <p className="text-xs opacity-60">{formatBytes(file.size)} · encrypted in your browser when you send</p>
        </div>
        <button type="button" aria-label="Remove file" onClick={() => onFile?.(undefined)} className="rounded p-1 opacity-60 hover:opacity-100">
          <XIcon className="size-4" />
        </button>
      </div>
    );
  return (
    <button
      type="button"
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => (e.preventDefault(), setDragging(true))}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile?.(f);
      }}
      className={cn(
        'flex w-full max-w-md flex-col items-center gap-2 rounded-[var(--form-radius)] border border-dashed px-6 py-10 text-center transition-colors',
        dragging ? 'border-[var(--form-accent)] bg-[color-mix(in_srgb,var(--form-accent)_8%,transparent)]' : 'border-current/30 hover:bg-current/[0.04]',
      )}
    >
      <UploadIcon className="size-6 opacity-70" />
      <span className="text-[16px]">
        <span className="font-medium underline underline-offset-4">Choose a file</span> or drag it here
      </span>
      <span className="text-xs opacity-60">Up to {LIMITS.fileBytes / 1024 / 1024} MB · encrypted in your browser before it’s sent</span>
      <input
        ref={inputRef}
        type="file"
        hidden
        accept={block.accept.length ? block.accept.join(',') : undefined}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile?.(f);
          e.target.value = '';
        }}
      />
    </button>
  );
}

// --- Consent -------------------------------------------------------------------

export function ConsentInput({ block, value, onChange, active }: InputProps<Extract<Question, { type: 'consent' }>>) {
  useKeys(active, (key) => {
    if (key === ' ' || key.toLowerCase() === 'a') onChange(value === true ? undefined : true);
  });
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={value === true}
      onClick={() => onChange(value === true ? undefined : true)}
      className={cn(
        'flex max-w-xl items-start gap-3 rounded-[var(--form-radius)] border px-4 py-3 text-left text-[16px] transition-colors',
        value === true ? 'border-[var(--form-accent)] bg-[color-mix(in_srgb,var(--form-accent)_8%,transparent)]' : 'border-current/20 hover:bg-current/[0.04]',
      )}
    >
      <span
        className={cn(
          'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded border transition-colors',
          value === true ? 'border-[var(--form-accent)] bg-[var(--form-accent)] text-[var(--form-button-text)]' : 'border-current/40',
        )}
      >
        {value === true && <CheckIcon className="size-3.5" strokeWidth={3} />}
      </span>
      <span className="whitespace-pre-line">{block.statement}</span>
    </button>
  );
}

/** The input for a question block. */
export function AnswerInput(props: InputProps<Question> & { block: Block }) {
  const b = props.block as Question;
  switch (b.type) {
    case 'short_text':
    case 'email':
    case 'phone':
    case 'url':
    case 'number':
      return <TextInput {...props} block={b} />;
    case 'long_text':
      return <LongTextInput {...props} block={b} />;
    case 'single_choice':
    case 'multiple_choice':
      return <ChoiceInput {...props} block={b} />;
    case 'dropdown':
      return <DropdownInput {...props} block={b} />;
    case 'yes_no':
      return <YesNoInput {...props} block={b} />;
    case 'rating':
      return <RatingInput {...props} block={b} />;
    case 'opinion_scale':
      return <ScaleInput {...props} block={b} />;
    case 'date':
      return <DateInput {...props} block={b} />;
    case 'file_upload':
      return <FileInput {...props} block={b} />;
    case 'consent':
      return <ConsentInput {...props} block={b} />;
  }
}
