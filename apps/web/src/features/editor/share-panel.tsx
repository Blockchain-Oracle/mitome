import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { CheckIcon, CopyIcon, DownloadIcon, ExternalLinkIcon, PencilIcon, RocketIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@mitome/ui/components/input-group';
import { ToggleGroup, ToggleGroupItem } from '@mitome/ui/components/toggle-group';
import { api, ApiError, type FormDetail } from '@/lib/api';
import { formKeys } from '@/features/forms/queries';
import { Spinner } from '@mitome/ui/components/spinner';
import { toast } from '@mitome/ui/components/sonner';
import { networkOf } from '@/lib/networks';
import { CheckInBlock } from '@/features/tickets/check-in-block';

type EmbedMode = 'standard' | 'popup' | 'slider' | 'fullpage';
const MODES: { mode: EmbedMode; label: string; hint: string }[] = [
  { mode: 'standard', label: 'Inline', hint: 'Sits inside your page, like a block of content.' },
  { mode: 'popup', label: 'Popup', hint: 'A button that opens the form over your page.' },
  { mode: 'slider', label: 'Slider', hint: 'A panel that slides in from the side.' },
  { mode: 'fullpage', label: 'Full page', hint: 'The form fills the whole page.' },
];

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  return {
    copied,
    copy: (key: string, text: string) => {
      void navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    },
  };
}

function Block({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="space-y-4 border-b py-8 last:border-b-0">
      <div className="space-y-1">
        <h2 className="text-sm font-medium">{title}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

export function SharePanel({
  form,
  unpublished,
  onDiscard,
  onPublish,
  onSettings,
}: {
  form: FormDetail;
  unpublished: boolean;
  onDiscard: () => void;
  onPublish: () => void;
  onSettings: () => void;
}) {
  const origin = window.location.origin;
  const link = `${origin}/f/${form.slug}`;
  const { copied, copy } = useCopy();
  const [mode, setMode] = useState<EmbedMode>('popup');
  const [svg, setSvg] = useState('');

  useEffect(() => {
    void QRCode.toString(link, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#171717', light: '#ffffff' } }).then(setSvg);
  }, [link]);

  if (!form.contractAddress) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="max-w-sm space-y-4 text-center">
          <h2 className="text-lg font-title tracking-tight">Publish to share it</h2>
          <p className="text-sm text-muted-foreground">Publishing gives your form its own contract on Midnight and a link people can open on any device. No wallet needed to answer.</p>
          <Button onClick={onPublish}>
            <RocketIcon />
            Publish
          </Button>
        </div>
      </div>
    );
  }

  const downloadQr = async () => {
    const png = await QRCode.toDataURL(link, { width: 1024, margin: 2, errorCorrectionLevel: 'M' });
    Object.assign(document.createElement('a'), { href: png, download: `${form.slug}-qr.png` }).click();
  };

  const snippet =
    mode === 'standard'
      ? `<div data-mitome-form="${form.slug}" style="width:100%;height:600px"></div>\n<script src="${origin}/embed.js" async></script>`
      : mode === 'popup'
        ? `<button data-mitome-popup="${form.slug}">Open the form</button>\n<script src="${origin}/embed.js" async></script>`
        : mode === 'slider'
          ? `<button data-mitome-slider="${form.slug}">Open the form</button>\n<script src="${origin}/embed.js" async></script>`
          : `<div data-mitome-form="${form.slug}" data-mitome-fullpage></div>\n<script src="${origin}/embed.js" async></script>`;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-6">
        {unpublished && (
          <div className="mt-6 flex flex-col gap-3 rounded-xl border border-seal/30 bg-seal-soft px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p>
              <span className="font-medium">You have unpublished changes.</span> <span className="text-muted-foreground">People still see the last published version.</span>
            </p>
            <div className="flex shrink-0 gap-2">
              <Button variant="ghost" size="sm" onClick={onDiscard}>
                Discard
              </Button>
              <Button size="sm" onClick={onPublish}>
                <RocketIcon /> Publish
              </Button>
            </div>
          </div>
        )}
        <Block title="Link" description="Anyone with the link can answer. Nobody needs an account or a wallet.">
          <InputGroup>
            <InputGroupInput readOnly value={link} className="font-mono text-sm" onFocus={(e) => e.currentTarget.select()} aria-label="Form link" />
            <InputGroupAddon align="inline-end">
              <InputGroupButton onClick={() => copy('link', link)} aria-label="Copy link">
                {copied === 'link' ? <CheckIcon /> : <CopyIcon />}
              </InputGroupButton>
              <InputGroupButton asChild aria-label="Open the form">
                <a href={link} target="_blank" rel="noreferrer">
                  <ExternalLinkIcon />
                </a>
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          <CustomLink form={form} origin={origin} />
        </Block>
        <Block title="QR code" description="For posters, slides and events.">
          <div className="flex items-end gap-4">
            <div className="size-36 rounded-xl border bg-white p-3" aria-label="QR code for the form link" dangerouslySetInnerHTML={{ __html: svg }} />
            <Button variant="outline" onClick={() => void downloadQr()}>
              <DownloadIcon />
              Download PNG
            </Button>
          </div>
        </Block>
        <Block title="Tickets and check-in" description="Each spot gets a ticket that works once. You check it against Midnight at the door.">
          <CheckInBlock form={form} onPublish={onPublish} onSettings={onSettings} />
        </Block>
        <Block title="Embed" description="Put the form on your own site. Answers are still sealed in the person’s browser.">
          <ToggleGroup type="single" variant="outline" value={mode} onValueChange={(m) => m && setMode(m as EmbedMode)}>
            {MODES.map((m) => (
              <ToggleGroupItem key={m.mode} value={m.mode}>
                {m.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <p className="text-sm text-muted-foreground">{MODES.find((m) => m.mode === mode)!.hint}</p>
          <div className="relative">
            <pre className="overflow-x-auto rounded-xl border bg-muted/40 p-4 pr-12 font-mono text-xs leading-relaxed">{snippet}</pre>
            <Button variant="ghost" size="icon-sm" className="absolute top-2 right-2" onClick={() => copy('embed', snippet)} aria-label="Copy embed code">
              {copied === 'embed' ? <CheckIcon /> : <CopyIcon />}
            </Button>
          </div>
        </Block>
        <Block title="On Midnight" description="Anyone can check this form’s rules and count its answers on chain.">
          <dl className="grid gap-3 text-sm sm:grid-cols-[140px_minmax(0,1fr)]">
            <dt className="text-muted-foreground">Network</dt>
            <dd className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {networkOf(form.network).label}
              {networkOf(form.network).explorer && (
                <a className="inline-flex items-center gap-1 text-muted-foreground underline underline-offset-4 hover:text-foreground" href={networkOf(form.network).explorer!(form.contractAddress!)} target="_blank" rel="noreferrer">
                  Open in explorer
                  <ExternalLinkIcon className="size-3.5" />
                </a>
              )}
            </dd>
            <dt className="text-muted-foreground">Contract</dt>
            <dd className="flex min-w-0 items-center gap-2">
              <span className="truncate font-mono text-xs">{form.contractAddress}</span>
              <Button variant="ghost" size="icon-xs" onClick={() => copy('contract', form.contractAddress!)} aria-label="Copy contract address">
                {copied === 'contract' ? <CheckIcon /> : <CopyIcon />}
              </Button>
            </dd>
            {form.rulesHash && (
              <>
                <dt className="text-muted-foreground">Rules hash</dt>
                <dd className="truncate font-mono text-xs">{form.rulesHash}</dd>
              </>
            )}
          </dl>
        </Block>
      </div>
    </div>
  );
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** A link of your own (/f/summer-party). The old one keeps working, so printed QR codes and posts don't break. */
function CustomLink({ form, origin }: { form: FormDetail; origin: string }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [slug, setSlug] = useState(form.slug);
  const save = useMutation({
    mutationFn: (next: string) => api<{ slug: string }>(`/api/forms/${form.id}/slug`, { method: 'PATCH', body: { slug: next } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: formKeys.detail(form.id) });
      setEditing(false);
      toast.success('Link changed', { description: 'The old link still works.' });
    },
  });
  const clean = slug.trim().toLowerCase();
  const problem = !clean
    ? null
    : clean.length < 3
      ? 'At least 3 characters'
      : clean.length > 48
        ? 'At most 48 characters'
        : !SLUG.test(clean)
          ? 'Use lowercase letters, numbers and single hyphens'
          : null;
  if (!editing)
    return (
      <button
        type="button"
        onClick={() => (setSlug(form.slug), setEditing(true))}
        className="mt-2 inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground"
      >
        <PencilIcon className="size-3.5" /> Change the link
      </button>
    );
  return (
    <form
      className="mt-3 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!problem && clean && clean !== form.slug) save.mutate(clean);
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <InputGroup className="w-full sm:w-auto sm:min-w-0 sm:flex-1">
          <InputGroupAddon className="font-mono text-xs text-muted-foreground">
            <span className="hidden sm:inline">{origin.replace(/^https?:\/\//, '')}</span>/f/
          </InputGroupAddon>
          <InputGroupInput
            autoFocus
            value={slug}
            onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/\s+/g, '-'))}
            className="font-mono text-sm"
            maxLength={48}
            aria-label="Your link"
            aria-invalid={Boolean(problem) || save.isError}
          />
        </InputGroup>
        <div className="ml-auto flex gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => (setEditing(false), save.reset())}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={Boolean(problem) || !clean || clean === form.slug || save.isPending}>
            {save.isPending && <Spinner />} Save
          </Button>
        </div>
      </div>
      <p className={problem || save.isError ? 'text-[13px] text-destructive' : 'text-[13px] text-muted-foreground'}>
        {problem ?? (save.error instanceof ApiError ? save.error.message : save.isError ? 'That didn’t save. Try again.' : 'The old link and printed QR codes keep working.')}
      </p>
    </form>
  );
}
