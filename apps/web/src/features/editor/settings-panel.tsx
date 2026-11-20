import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouteContext } from '@tanstack/react-router';
import { CirclePauseIcon, CirclePlayIcon, LockIcon } from 'lucide-react';
import type { FormDocument, Settings } from '@mitome/form-schema';
import { Button } from '@mitome/ui/components/button';
import { Input } from '@mitome/ui/components/input';
import { Label } from '@mitome/ui/components/label';
import { Switch } from '@mitome/ui/components/switch';
import { Textarea } from '@mitome/ui/components/textarea';
import { ToggleGroup, ToggleGroupItem } from '@mitome/ui/components/toggle-group';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@mitome/ui/components/dialog';
import { Spinner } from '@mitome/ui/components/spinner';
import { toast } from '@mitome/ui/components/sonner';
import type { FormDetail } from '@/lib/api';
import { formKeys } from '@/features/forms/queries';
import { runOwnerAction } from '@/features/forms/owner-actions';

const toLocalInput = (unix?: number) => {
  if (!unix) return '';
  const d = new Date(unix * 1000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromLocalInput = (v: string) => (v ? Math.floor(new Date(v).getTime() / 1000) : undefined);

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="grid gap-6 border-b py-8 last:border-b-0 md:grid-cols-[220px_minmax(0,1fr)]">
      <div className="space-y-1">
        <h2 className="text-sm font-medium">{title}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      <div className="min-w-0 space-y-5">{children}</div>
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm">{label}</Label>
      {children}
      {hint && <p className="text-xs text-subtle-foreground">{hint}</p>}
    </div>
  );
}

export function SettingsPanel({ form, doc, update }: { form: FormDetail; doc: FormDocument; update: (change: (d: FormDocument) => FormDocument) => void }) {
  const s = doc.settings;
  const set = (patch: Partial<Settings>) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
  const sealed = form.contractAddress ? 'Sealed into the form’s contract when you publish. After answers arrive, changing it needs a copy of the form.' : 'Sealed into the form’s contract when you publish.';

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-6">
        {form.contractAddress && <LiveControls form={form} />}
        <Section title="When it’s open" description="Midnight enforces these times, not just this page.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Opens" hint={sealed}>
              <Input type="datetime-local" value={toLocalInput(s.opensAt)} onChange={(e) => set({ opensAt: fromLocalInput(e.target.value) })} />
            </Field>
            <Field label="Closes">
              <Input type="datetime-local" value={toLocalInput(s.closesAt)} onChange={(e) => set({ closesAt: fromLocalInput(e.target.value) })} />
            </Field>
          </div>
          <Field label="Response limit" hint="Stop after this many answers. Leave empty for no limit.">
            <Input
              type="number"
              min={1}
              className="max-w-40"
              value={s.responseLimit ?? ''}
              onChange={(e) => set({ responseLimit: e.target.value ? Math.max(1, Number(e.target.value)) : undefined })}
            />
          </Field>
          <Field label="Message when closed">
            <Textarea rows={2} value={s.closedMessage} onChange={(e) => set({ closedMessage: e.target.value })} />
          </Field>
        </Section>
        <Section title="How it feels" description="What people see while answering.">
          <Field label="Layout">
            <ToggleGroup type="single" variant="outline" value={s.layout} onValueChange={(layout) => layout && set({ layout: layout as Settings['layout'] })}>
              <ToggleGroupItem value="one_per_screen">One question at a time</ToggleGroupItem>
              <ToggleGroupItem value="single_page">All on one page</ToggleGroupItem>
            </ToggleGroup>
          </Field>
          <Toggle label="Progress bar" checked={s.progressBar} onChange={(progressBar) => set({ progressBar })} />
          <Toggle label="Let people go back" checked={s.allowBack} onChange={(allowBack) => set({ allowBack })} />
        </Section>
        <Section title="Words" description="Write these in your form’s language.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Next button">
              <Input value={s.strings.next} maxLength={30} onChange={(e) => set({ strings: { ...s.strings, next: e.target.value } })} />
            </Field>
            <Field label="Submit button">
              <Input value={s.strings.submit} maxLength={30} onChange={(e) => set({ strings: { ...s.strings, submit: e.target.value } })} />
            </Field>
            <Field label="When a required answer is missing">
              <Input value={s.strings.required} maxLength={80} onChange={(e) => set({ strings: { ...s.strings, required: e.target.value } })} />
            </Field>
            <Field label="“Other” choice">
              <Input value={s.strings.otherChoice} maxLength={30} onChange={(e) => set({ strings: { ...s.strings, otherChoice: e.target.value } })} />
            </Field>
          </div>
        </Section>
      </div>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-4 text-sm">
      {label}
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

/** Pause, resume or close a live form: owner actions, signed here and recorded on Midnight. */
function LiveControls({ form }: { form: FormDetail }) {
  const { me, keys } = useRouteContext({ from: '/_app' });
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<'PAUSED' | 'OPEN' | 'CLOSED' | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);

  const change = async (phase: 'PAUSED' | 'OPEN' | 'CLOSED') => {
    if (!me.workspace) return;
    setPending(phase);
    const label = { PAUSED: 'Pausing', OPEN: 'Resuming', CLOSED: 'Closing' }[phase];
    const id = toast.loading(`${label} the form on Midnight…`);
    try {
      const result = await runOwnerAction({ id: form.id, contractAddress: form.contractAddress! }, me.workspace.id, keys, { action: 'setPhase', phase });
      if (result.status === 'done') toast.success({ PAUSED: 'Paused. New answers are refused.', OPEN: 'Open again.', CLOSED: 'Closed for good.' }[phase], { id });
      else toast.error(result.error ?? 'That didn’t go through. Try again.', { id });
      await queryClient.invalidateQueries({ queryKey: formKeys.all });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'That didn’t go through.', { id });
    } finally {
      setPending(null);
      setConfirmClose(false);
    }
  };

  const busy = pending !== null || form.status === 'publishing';
  return (
    <Section title="Answers" description="Signed with your workspace key and enforced by the form’s contract.">
      <div className="flex flex-wrap gap-2">
        {form.status === 'paused' ? (
          <Button variant="outline" disabled={busy} onClick={() => void change('OPEN')}>
            {pending === 'OPEN' ? <Spinner /> : <CirclePlayIcon />}
            Resume answers
          </Button>
        ) : (
          <Button variant="outline" disabled={busy || form.status === 'closed'} onClick={() => void change('PAUSED')}>
            {pending === 'PAUSED' ? <Spinner /> : <CirclePauseIcon />}
            Pause answers
          </Button>
        )}
        <Button variant="outline" className="text-destructive" disabled={busy || form.status === 'closed'} onClick={() => setConfirmClose(true)}>
          <LockIcon />
          Close for good
        </Button>
      </div>
      <Dialog open={confirmClose} onOpenChange={(o) => !pending && setConfirmClose(o)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Close this form for good?</DialogTitle>
            <DialogDescription>Its contract will refuse every new answer, and it can’t be reopened. The answers you have stay yours.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmClose(false)} disabled={pending !== null}>
              Keep it open
            </Button>
            <Button variant="destructive" onClick={() => void change('CLOSED')} disabled={pending !== null}>
              {pending === 'CLOSED' && <Spinner />}
              Close for good
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}
