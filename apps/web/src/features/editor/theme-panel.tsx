import { useEffect, useRef, useState } from 'react';
import { AlertTriangleIcon, CheckIcon } from 'lucide-react';
import type { FormDocument, Theme } from '@mitome/form-schema';
import { Input } from '@mitome/ui/components/input';
import { Label } from '@mitome/ui/components/label';
import { ToggleGroup, ToggleGroupItem } from '@mitome/ui/components/toggle-group';
import { cn } from '@mitome/ui/lib/utils';
import type { FormDetail } from '@/lib/api';
import { FONTS } from '@/features/respond/theme';
import { PreviewFrame, type Device } from './preview-frame';
import { PreviewToolbar } from './preview-dialog';
import { COVERS } from '@/features/templates/covers';

type Colors = Theme['colors'];

/** Curated starting points; every colour stays editable. */
const PRESETS: { id: string; name: string; mode: Theme['mode']; colors: Colors }[] = [
  { id: 'mitome', name: 'Mitome', mode: 'light', colors: { background: '#ffffff', text: '#171717', accent: '#171717', buttonText: '#ffffff' } },
  { id: 'midnight', name: 'Midnight', mode: 'dark', colors: { background: '#0b0b10', text: '#ededed', accent: '#8ab4ff', buttonText: '#0b0b10' } },
  { id: 'paper', name: 'Paper', mode: 'light', colors: { background: '#faf7f2', text: '#2b2a28', accent: '#c2410c', buttonText: '#ffffff' } },
  { id: 'forest', name: 'Forest', mode: 'light', colors: { background: '#f3f6f1', text: '#1d2a1f', accent: '#2f6f3e', buttonText: '#ffffff' } },
  { id: 'ocean', name: 'Ocean', mode: 'light', colors: { background: '#f2f7fb', text: '#0f2333', accent: '#0062d1', buttonText: '#ffffff' } },
  { id: 'grape', name: 'Grape', mode: 'light', colors: { background: '#faf6ff', text: '#2e1065', accent: '#7c3aed', buttonText: '#ffffff' } },
];

const COLOR_FIELDS: { key: keyof Colors; label: string }[] = [
  { key: 'background', label: 'Background' },
  { key: 'text', label: 'Text' },
  { key: 'accent', label: 'Buttons and highlights' },
  { key: 'buttonText', label: 'Button text' },
];

const RADII: Theme['radius'][] = ['none', 'small', 'medium', 'large', 'full'];

/** WCAG contrast ratio between two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

const HEX = /^#[0-9a-fA-F]{6}$/;

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  const typing = useRef(false);
  // A preset or the picker changed the colour: show it, unless the hex box is being typed in.
  useEffect(() => {
    if (!typing.current) setText(value);
  }, [value]);
  return (
    <div className="flex items-center gap-3">
      <label className="relative size-8 shrink-0 cursor-pointer overflow-hidden rounded-md border shadow-xs" style={{ background: value }}>
        <span className="sr-only">{label}</span>
        <input type="color" value={value} onChange={(e) => (onChange(e.target.value), setText(e.target.value))} className="absolute inset-0 size-full cursor-pointer opacity-0" />
      </label>
      <span className="min-w-0 flex-1 text-sm">{label}</span>
      <Input
        aria-label={`${label} hex`}
        value={text}
        onFocus={() => (typing.current = true)}
        onBlur={() => ((typing.current = false), setText(value))}
        onChange={(e) => {
          setText(e.target.value);
          if (HEX.test(e.target.value)) onChange(e.target.value.toLowerCase());
        }}
        className="h-8 w-24 font-mono text-xs"
      />
    </div>
  );
}

/** The form's look: colours, font, corners, logo and background, with the real form beside it. */
export function ThemePanel({ form, doc, update }: { form: FormDetail; doc: FormDocument; update: (change: (d: FormDocument) => FormDocument) => void }) {
  const theme = doc.theme;
  const [device, setDevice] = useState<Device>('desktop');
  const [run, setRun] = useState(0);
  const setTheme = (patch: Partial<Theme>) => update((d) => ({ ...d, theme: { ...d.theme, ...patch } }));
  const setColor = (key: keyof Colors, v: string) => setTheme({ colors: { ...theme.colors, [key]: v }, preset: 'custom' });

  const textContrast = contrast(theme.colors.text, theme.colors.background);
  const buttonContrast = contrast(theme.colors.buttonText, theme.colors.accent);
  const lowContrast = [textContrast < 4.5 && 'text on the background', buttonContrast < 4.5 && 'button text on buttons'].filter(Boolean);

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="w-80 shrink-0 space-y-6 overflow-y-auto border-r p-4">
        <section className="space-y-2">
          <h3 className="text-sm font-medium">Presets</h3>
          <div className="grid grid-cols-3 gap-2">
            {PRESETS.map((p) => {
              const on = theme.preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setTheme({ preset: p.id, mode: p.mode, colors: p.colors })}
                  aria-pressed={on}
                  className={cn('space-y-1.5 rounded-lg border p-1.5 text-left transition-colors hover:bg-muted', on && 'border-foreground ring-1 ring-foreground')}
                >
                  <span className="flex h-10 items-end gap-1 rounded-md p-1.5" style={{ background: p.colors.background }}>
                    <span className="h-1.5 flex-1 rounded-full" style={{ background: p.colors.text, opacity: 0.8 }} />
                    <span className="h-3 w-4 rounded-sm" style={{ background: p.colors.accent }} />
                  </span>
                  <span className="flex items-center gap-1 px-0.5 text-xs">
                    {on && <CheckIcon className="size-3" />}
                    {p.name}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-medium">Colours</h3>
          {COLOR_FIELDS.map((f) => (
            <ColorRow key={f.key} label={f.label} value={theme.colors[f.key]} onChange={(v) => setColor(f.key, v)} />
          ))}
          {lowContrast.length > 0 && (
            <p className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/5 p-2 text-xs">
              <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0 text-warning" />
              Hard to read: {lowContrast.join(' and ')}. Aim for more contrast so everyone can read your form.
            </p>
          )}
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Scheme</Label>
            <ToggleGroup type="single" variant="outline" size="sm" value={theme.mode} onValueChange={(m) => m && setTheme({ mode: m as Theme['mode'] })}>
              <ToggleGroupItem value="light">Light</ToggleGroupItem>
              <ToggleGroupItem value="dark">Dark</ToggleGroupItem>
            </ToggleGroup>
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-medium">Font</h3>
          <div className="grid gap-1.5">
            {Object.entries(FONTS).map(([name, family]) => (
              <button
                key={name}
                type="button"
                onClick={() => setTheme({ font: name })}
                aria-pressed={theme.font === name}
                className={cn('flex items-center justify-between rounded-md border px-3 py-2 text-left transition-colors hover:bg-muted', theme.font === name && 'border-foreground')}
                style={{ fontFamily: family }}
              >
                <span>{name}</span>
                <span className="text-muted-foreground">Aa</span>
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-medium">Corners</h3>
          <ToggleGroup type="single" variant="outline" size="sm" value={theme.radius} onValueChange={(r) => r && setTheme({ radius: r as Theme['radius'] })} className="w-full">
            {RADII.map((r) => (
              <ToggleGroupItem key={r} value={r} aria-label={r} className="flex-1">
                <span className="size-3.5 border-2 border-current" style={{ borderRadius: r === 'none' ? 0 : r === 'small' ? 2 : r === 'medium' ? 4 : r === 'large' ? 6 : 999 }} />
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-medium">Images</h3>
          <CoverField value={theme.coverImageUrl} onChange={(coverImageUrl) => setTheme({ coverImageUrl })} />
          <UrlField label="Logo" value={theme.logoUrl} onChange={(logoUrl) => setTheme({ logoUrl })} />
          <UrlField label="Background image" value={theme.backgroundImageUrl} onChange={(backgroundImageUrl) => setTheme({ backgroundImageUrl })} />
          <p className="text-xs text-muted-foreground">Links to images you host (https). People’s browsers load them when they open the form.</p>
        </section>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col bg-muted/40">
        <div className="flex h-11 shrink-0 items-center justify-end gap-3 border-b bg-background px-4">
          <PreviewToolbar device={device} onDevice={setDevice} onRestart={() => setRun((n) => n + 1)} />
        </div>
        <div className={cn('flex min-h-0 flex-1 items-center justify-center', device === 'phone' && 'p-6')}>
          <PreviewFrame form={form} doc={doc} device={device} run={run} />
        </div>
      </div>
    </div>
  );
}

/** The cover over the welcome screen and on tickets: one of Mitome's patterns, none, or an image you host. */
function CoverField({ value, onChange }: { value?: string; onChange: (v: string | undefined) => void }) {
  const own = value && !value.startsWith('/covers/') ? value : undefined;
  return (
    <div className="space-y-2">
      <Label className="text-xs text-muted-foreground">Cover</Label>
      <div role="radiogroup" aria-label="Cover" className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          role="radio"
          aria-checked={!value}
          onClick={() => onChange(undefined)}
          className={cn('flex aspect-[12/5] items-center justify-center rounded-md border text-[11px] text-muted-foreground outline-none hover:border-foreground/30 focus-visible:ring-3 focus-visible:ring-ring/40', !value && 'border-foreground ring-1 ring-foreground')}
        >
          None
        </button>
        {COVERS.map((c) => (
          <button
            key={c.url}
            type="button"
            role="radio"
            aria-checked={value === c.url}
            aria-label={c.name}
            title={c.name}
            onClick={() => onChange(c.url)}
            className={cn('overflow-hidden rounded-md border outline-none hover:border-foreground/30 focus-visible:ring-3 focus-visible:ring-ring/40', value === c.url && 'border-foreground ring-1 ring-foreground')}
          >
            <img src={c.url} alt="" className="aspect-[12/5] w-full object-cover" />
          </button>
        ))}
      </div>
      <UrlField label="Or your own banner or logo (an https image link)" value={own} onChange={(v) => onChange(v)} />
    </div>
  );
}

function UrlField({ label, value, onChange }: { label: string; value?: string; onChange: (v: string | undefined) => void }) {
  const [text, setText] = useState(value ?? '');
  const valid = (v: string) => {
    try {
      return new URL(v).protocol === 'https:';
    } catch {
      return false;
    }
  };
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Input
        value={text}
        placeholder="https://"
        onChange={(e) => {
          const v = e.target.value.trim();
          setText(e.target.value);
          if (!v) onChange(undefined);
          else if (valid(v)) onChange(v);
        }}
        aria-invalid={!!text.trim() && !valid(text.trim())}
      />
    </div>
  );
}
