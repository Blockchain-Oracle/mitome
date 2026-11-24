import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CheckIcon, ChevronsUpDownIcon, XIcon } from 'lucide-react';
import { COUNTRIES, countryName, LIMITS, webUrl, type Block, type Check, type FormDocument, type ListKind } from '@mitome/form-schema';
import { Input } from '@mitome/ui/components/input';
import { Label } from '@mitome/ui/components/label';
import { Switch } from '@mitome/ui/components/switch';
import { Button } from '@mitome/ui/components/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@mitome/ui/components/select';
import { ToggleGroup, ToggleGroupItem } from '@mitome/ui/components/toggle-group';
import { Popover, PopoverContent, PopoverTrigger } from '@mitome/ui/components/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@mitome/ui/components/command';
import { api } from '@/lib/api';
import { specOf } from './blocks';
import type { Selection } from './block-list';
import { PROVIDER_NAMES, useAccountProviders } from './providers';
import { Flag } from '@/components/flag';

type OwnerList = { id: string; kind: ListKind; name: string; entries: number };
const listsQuery = { queryKey: ['lists'], queryFn: () => api<{ lists: OwnerList[] }>('/api/lists').then((r) => r.lists) };

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium text-muted-foreground">{label}</Label>
      {children}
      {hint && <p className="text-xs text-subtle-foreground">{hint}</p>}
    </div>
  );
}

function SwitchRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = `sw-${label.replace(/\W+/g, '-')}`;
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="space-y-0.5">
        <Label htmlFor={id} className="text-sm font-normal">
          {label}
        </Label>
        {hint && <p className="text-xs text-subtle-foreground">{hint}</p>}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

interface Props {
  doc: FormDocument;
  selection: Selection;
  update: (change: (d: FormDocument) => FormDocument) => void;
}

export function Inspector({ doc, selection, update }: Props) {
  if (selection.kind === 'welcome' && doc.welcome) {
    const w = doc.welcome;
    return (
      <Panel title="Welcome screen">
        <SwitchRow
          label="Show a welcome screen"
          hint={w.enabled ? undefined : 'Off: people start at the first question. Your words are kept for when you turn it back on.'}
          checked={w.enabled}
          onChange={(enabled) => update((d) => ({ ...d, welcome: { ...w, enabled } }))}
        />
        <Row label="Button">
          <Input value={w.buttonLabel} maxLength={40} onChange={(e) => update((d) => ({ ...d, welcome: { ...w, buttonLabel: e.target.value } }))} />
        </Row>
      </Panel>
    );
  }
  if (selection.kind === 'ending') {
    const e = doc.endings.find((x) => x.id === selection.id);
    if (!e) return null;
    return (
      <Panel title="Ending">
        <Row label="After answering">
          <ToggleGroup
            type="single"
            variant="outline"
            value={e.type}
            onValueChange={(v) =>
              v &&
              update((d) => ({
                ...d,
                endings: d.endings.map((x) => (x.id !== e.id ? x : v === 'redirect' ? { id: x.id, type: 'redirect', url: 'https://' } : { id: x.id, type: 'thank_you', title: 'Thanks, your answer is in.' })),
              }))
            }
          >
            <ToggleGroupItem value="thank_you">Show a message</ToggleGroupItem>
            <ToggleGroupItem value="redirect">Go to a link</ToggleGroupItem>
          </ToggleGroup>
        </Row>
        {e.type === 'redirect' && (
          <Row label="Link">
            <Input value={e.url} onChange={(ev) => update((d) => ({ ...d, endings: d.endings.map((x) => (x.id === e.id ? { ...e, url: ev.target.value } : x)) }))} />
          </Row>
        )}
      </Panel>
    );
  }
  if (selection.kind !== 'block') return null;
  const b = doc.blocks.find((x) => x.id === selection.id);
  if (!b) return null;
  const set = (patch: Partial<Block>) => update((d) => ({ ...d, blocks: d.blocks.map((x) => (x.id === b.id ? ({ ...x, ...patch } as Block) : x)) }));
  const spec = specOf(b);

  return (
    <Panel title={spec.label} icon={<spec.icon className="size-3.5" />}>
      {'required' in b && <SwitchRow label="Required" checked={b.required} onChange={(required) => set({ required })} />}
      <QuestionSettings block={b} set={set} />
      {b.type !== 'statement' && b.type !== 'verification' && <MediaRow key={b.id} url={b.mediaUrl} onChange={(mediaUrl) => set({ mediaUrl } as Partial<Block>)} />}
      {b.type === 'verification' && <CheckSettings check={b.check} setCheck={(check) => set({ check } as Partial<Block>)} />}
    </Panel>
  );
}

function Panel({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-5 p-4">
      <div className="flex items-center gap-2 text-sm font-medium">
        {icon && <span className="text-muted-foreground">{icon}</span>}
        {title}
      </div>
      {children}
    </div>
  );
}

function QuestionSettings({ block: b, set }: { block: Block; set: (patch: Partial<Block>) => void }) {
  switch (b.type) {
    case 'short_text':
    case 'long_text': {
      const cap = b.type === 'short_text' ? LIMITS.shortTextLength : LIMITS.longTextLength;
      return (
        <>
          <Row label="Placeholder">
            <Input value={b.placeholder ?? ''} onChange={(e) => set({ placeholder: e.target.value || undefined })} />
          </Row>
          <Row label="Most characters" hint={`Empty allows up to ${cap.toLocaleString()}.`}>
            <Input
              type="number"
              min={1}
              max={cap}
              value={b.maxLength ?? ''}
              onChange={(e) => set({ maxLength: e.target.value === '' ? undefined : Math.min(cap, Math.max(1, Math.round(Number(e.target.value)) || 1)) })}
            />
          </Row>
        </>
      );
    }
    case 'number':
      return (
        <div className="grid grid-cols-2 gap-3">
          <Row label="At least">
            <Input type="number" value={b.min ?? ''} onChange={(e) => set({ min: e.target.value === '' ? undefined : Number(e.target.value) })} />
          </Row>
          <Row label="At most">
            <Input type="number" value={b.max ?? ''} onChange={(e) => set({ max: e.target.value === '' ? undefined : Number(e.target.value) })} />
          </Row>
        </div>
      );
    case 'single_choice':
    case 'multiple_choice': {
      const most = b.choices.length + (b.allowOther ? 1 : 0);
      const pick = (v: string) => (v === '' ? undefined : Math.min(most, Math.max(0, Math.round(Number(v)) || 0)));
      return (
        <>
          <SwitchRow label="“Other” option" hint="People can type their own answer." checked={b.allowOther} onChange={(allowOther) => set({ allowOther })} />
          <SwitchRow label="Shuffle choices" checked={b.shuffle} onChange={(shuffle) => set({ shuffle })} />
          {b.type === 'multiple_choice' && (
            <div className="grid grid-cols-2 gap-3">
              <Row label="Fewest picks">
                <Input type="number" min={0} max={most} placeholder="Any" value={b.minSelected ?? ''} onChange={(e) => set({ minSelected: pick(e.target.value) })} />
              </Row>
              <Row label="Most picks">
                <Input type="number" min={1} max={most} placeholder="Any" value={b.maxSelected ?? ''} onChange={(e) => set({ maxSelected: pick(e.target.value) || undefined })} />
              </Row>
            </div>
          )}
        </>
      );
    }
    case 'rating':
      return (
        <div className="grid grid-cols-2 gap-3">
          <Row label="Steps">
            <Select value={String(b.steps)} onValueChange={(v) => set({ steps: Number(v) })}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: LIMITS.ratingSteps.max - LIMITS.ratingSteps.min + 1 }, (_, i) => i + LIMITS.ratingSteps.min).map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row label="Shape">
            <Select value={b.shape} onValueChange={(shape) => set({ shape: shape as typeof b.shape })}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(['star', 'heart', 'thumb', 'number'] as const).map((s) => (
                  <SelectItem key={s} value={s} className="capitalize">
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
        </div>
      );
    case 'opinion_scale':
      return (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Row label="From">
              <Select value={String(b.from)} onValueChange={(v) => set({ from: Number(v) as 0 | 1 })}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">0</SelectItem>
                  <SelectItem value="1">1</SelectItem>
                </SelectContent>
              </Select>
            </Row>
            <Row label="To">
              <Select value={String(b.to)} onValueChange={(v) => set({ to: Number(v) })}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[5, 6, 7, 8, 9, 10].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Row>
          </div>
          <Row label="Label for the low end">
            <Input value={b.labels.start ?? ''} onChange={(e) => set({ labels: { ...b.labels, start: e.target.value || undefined } })} />
          </Row>
          <Row label="Label for the middle">
            <Input value={b.labels.middle ?? ''} onChange={(e) => set({ labels: { ...b.labels, middle: e.target.value || undefined } })} />
          </Row>
          <Row label="Label for the high end">
            <Input value={b.labels.end ?? ''} onChange={(e) => set({ labels: { ...b.labels, end: e.target.value || undefined } })} />
          </Row>
        </>
      );
    case 'date':
      return (
        <Row label="Format">
          <ToggleGroup type="single" variant="outline" value={b.format} onValueChange={(f) => f && set({ format: f as typeof b.format })}>
            <ToggleGroupItem value="DMY">DD/MM/YYYY</ToggleGroupItem>
            <ToggleGroupItem value="MDY">MM/DD/YYYY</ToggleGroupItem>
            <ToggleGroupItem value="YMD">YYYY/MM/DD</ToggleGroupItem>
          </ToggleGroup>
        </Row>
      );
    case 'file_upload':
      return (
        <Row label="Accepted files" hint="Comma separated, e.g. .pdf, image/*. Empty accepts anything up to 25 MB.">
          <Input
            value={b.accept.join(', ')}
            onChange={(e) => set({ accept: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
            placeholder=".pdf, image/*"
          />
        </Row>
      );
    case 'statement':
      return (
        <Row label="Button">
          <Input value={b.buttonLabel ?? ''} placeholder="Continue" onChange={(e) => set({ buttonLabel: e.target.value || undefined })} />
        </Row>
      );
    default:
      return null;
  }
}

function ListPicker({ kind, value, onChange }: { kind: ListKind; value?: { listId: string; name: string }; onChange: (l: { listId: string; name: string } | undefined) => void }) {
  const { data: lists = [] } = useQuery(listsQuery);
  const mine = lists.filter((l) => l.kind === kind);
  return (
    <Row label="List" hint={mine.length === 0 ? undefined : 'Entries are hashed in your browser; Mitome never sees the list.'}>
      {mine.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No {kind} lists yet.{' '}
          <Link to="/settings" hash="lists" className="text-foreground underline underline-offset-4">
            Upload one
          </Link>
        </p>
      ) : (
        <Select value={value?.listId ?? ''} onValueChange={(id) => {
          const l = mine.find((x) => x.id === id);
          onChange(l ? { listId: l.id, name: l.name } : undefined);
        }}>
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Choose a list" />
          </SelectTrigger>
          <SelectContent>
            {mine.map((l) => (
              <SelectItem key={l.id} value={l.id}>
                {l.name} <span className="text-muted-foreground">· {l.entries.toLocaleString()}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Row>
  );
}

function CountryPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const all = COUNTRIES.map((c) => ({ code: c.alpha3, name: countryName(c.alpha3) })).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" className="w-full justify-between font-normal">
            {value.length === 0 ? 'Choose countries' : `${value.length} ${value.length === 1 ? 'country' : 'countries'}`}
            <ChevronsUpDownIcon className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-72 p-0" align="start">
          <Command>
            <CommandInput placeholder="Search countries" />
            <CommandList>
              <CommandEmpty>No country by that name.</CommandEmpty>
              <CommandGroup>
                {all.map((c) => {
                  const on = value.includes(c.code);
                  return (
                    <CommandItem key={c.code} value={`${c.name} ${c.code}`} onSelect={() => onChange(on ? value.filter((x) => x !== c.code) : [...value, c.code])}>
                      <CheckIcon className={on ? 'opacity-100' : 'opacity-0'} />
                      <Flag alpha3={c.code} />
                      {c.name}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <div className="flex flex-wrap gap-1">
        {value.map((code) => (
          <span key={code} className="inline-flex items-center gap-1.5 rounded-md border bg-muted/50 py-0.5 pr-1 pl-1.5 text-xs">
            <Flag alpha3={code} />
            {countryName(code)}
            <button aria-label={`Remove ${countryName(code)}`} onClick={() => onChange(value.filter((x) => x !== code))} className="text-muted-foreground hover:text-foreground">
              <XIcon className="size-3" />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

function CheckSettings({ check: c, setCheck }: { check: Check; setCheck: (c: Check) => void }) {
  const providers = useAccountProviders();
  switch (c.kind) {
    case 'age':
      return (
        <Row label="Minimum age" hint="Proven from the passport chip. The form only learns yes or no.">
          <Input type="number" min={LIMITS.minAge} max={LIMITS.maxAge} value={c.minAge} onChange={(e) => setCheck({ ...c, minAge: Math.min(LIMITS.maxAge, Math.max(LIMITS.minAge, Number(e.target.value) || LIMITS.minAge)) })} />
        </Row>
      );
    case 'country':
      return (
        <>
          <Row label="Countries">
            <ToggleGroup type="single" variant="outline" value={c.mode} onValueChange={(mode) => mode && setCheck({ ...c, mode: mode as typeof c.mode })}>
              <ToggleGroupItem value="allow">Only these</ToggleGroupItem>
              <ToggleGroupItem value="block">Everyone except</ToggleGroupItem>
            </ToggleGroup>
          </Row>
          <CountryPicker value={c.countries} onChange={(countries) => setCheck({ ...c, countries })} />
        </>
      );
    case 'person':
      return <p className="text-sm text-muted-foreground">Each passport can answer once. The form never learns which passport it was.</p>;
    case 'identity':
      return (
        <>
          <SwitchRow label="Check sanctions lists" hint="US, UK, EU and Swiss lists." checked={c.sanctions} onChange={(sanctions) => setCheck({ ...c, sanctions })} />
          <SwitchRow label="Face match" hint="A live selfie must match the document photo." checked={c.faceMatch} onChange={(faceMatch) => setCheck({ ...c, faceMatch })} />
        </>
      );
    case 'email':
      return (
        <>
          <Row label="Accept">
            <ToggleGroup type="single" variant="outline" value={c.mode} onValueChange={(mode) => mode && setCheck({ ...c, mode: mode as typeof c.mode })}>
              <ToggleGroupItem value="domain">Addresses at a domain</ToggleGroupItem>
              <ToggleGroupItem value="list">My list</ToggleGroupItem>
            </ToggleGroup>
          </Row>
          {c.mode === 'domain' ? (
            <Row label="Domains" hint="Comma separated, e.g. acme.com, acme.co.uk">
              <Input
                value={(c.domains ?? []).join(', ')}
                placeholder="acme.com"
                onChange={(e) => setCheck({ ...c, domains: e.target.value.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean) })}
              />
            </Row>
          ) : (
            <ListPicker kind="email" value={c.list} onChange={(list) => setCheck({ ...c, list })} />
          )}
        </>
      );
    case 'account':
      return (
        <>
          <Row label="Accounts">
            <ToggleGroup
              type="multiple"
              variant="outline"
              value={c.providers}
              onValueChange={(providers) => providers.length && setCheck({ ...c, providers: providers as typeof c.providers })}
            >
              {(['github', 'discord', 'x'] as const).map((p) => (
                <ToggleGroupItem key={p} value={p} disabled={!providers[p] && !c.providers.includes(p)}>
                  {PROVIDER_NAMES[p]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Row>
          {c.providers.some((p) => !providers[p]) ? (
            <p className="text-xs text-warning">
              {c.providers.filter((p) => !providers[p]).map((p) => PROVIDER_NAMES[p]).join(' and ')} sign-in isn’t set up on this Mitome server, so people couldn’t pass this check. Remove it, or
              set up the provider’s app first.
            </p>
          ) : (
            !providers.any && <p className="text-xs text-muted-foreground">No account sign-ins are set up on this Mitome server yet.</p>
          )}
          <ListPicker kind="account" value={c.list} onChange={(list) => setCheck({ ...c, list })} />
        </>
      );
    case 'token':
      return (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Row label="Chain">
              <Select value={c.chain} onValueChange={(chain) => setCheck({ ...c, chain: chain as typeof c.chain })}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ethereum">Ethereum</SelectItem>
                  <SelectItem value="base">Base</SelectItem>
                </SelectContent>
              </Select>
            </Row>
            <Row label="Kind">
              <Select value={c.standard} onValueChange={(standard) => setCheck({ ...c, standard: standard as typeof c.standard })}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="erc20">Token (ERC-20)</SelectItem>
                  <SelectItem value="erc721">NFT (ERC-721)</SelectItem>
                </SelectContent>
              </Select>
            </Row>
          </div>
          <Row label="Contract address">
            <Input value={c.contract} spellCheck={false} className="font-mono text-xs" onChange={(e) => setCheck({ ...c, contract: e.target.value.trim() })} />
          </Row>
          <div className="grid grid-cols-2 gap-3">
            <Row label="Name shown">
              <Input value={c.label} onChange={(e) => setCheck({ ...c, label: e.target.value })} />
            </Row>
            <Row label="Minimum" hint={c.standard === 'erc20' ? 'In the token’s smallest unit' : 'Number of NFTs'}>
              <Input value={c.minBalance} inputMode="numeric" onChange={(e) => /^\d*$/.test(e.target.value) && setCheck({ ...c, minBalance: e.target.value || '0' })} />
            </Row>
          </div>
        </>
      );
    case 'wallet':
      return <ListPicker kind="wallet" value={c.list} onChange={(list) => list && setCheck({ ...c, list })} />;
  }
}

/** An image or video shown under the question: a web link to a picture, or an .mp4 / .webm file. */
function MediaRow({ url, onChange }: { url?: string; onChange: (url: string | undefined) => void }) {
  const [draft, setDraft] = useState(url ?? '');
  const valid = draft === '' || webUrl.safeParse(draft).success;
  return (
    <Row label="Image or video" hint={valid ? 'A link to a picture, or to an .mp4 or .webm video.' : undefined}>
      <Input
        value={draft}
        placeholder="https://"
        spellCheck={false}
        aria-invalid={!valid || undefined}
        onChange={(e) => {
          const v = e.target.value.trim();
          setDraft(v);
          if (v === '' || webUrl.safeParse(v).success) onChange(v || undefined);
        }}
      />
      {!valid && <p className="text-xs text-destructive">Use a web address starting with https://</p>}
      {url && valid && (
        <div className="overflow-hidden rounded-md border bg-muted/40">
          {/\.(mp4|webm)(\?|$)/i.test(url) ? <video src={url} muted className="max-h-32 w-full object-cover" /> : <img src={url} alt="" className="max-h-32 w-full object-cover" />}
        </div>
      )}
    </Row>
  );
}
