import { useEffect, useRef, useState } from 'react';
import { Link, createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRightIcon } from 'lucide-react';
import { toast } from '@mitome/ui/components/sonner';
import { Button } from '@mitome/ui/components/button';
import { Input } from '@mitome/ui/components/input';
import { Field, FieldLabel } from '@mitome/ui/components/field';
import { Seal } from '@mitome/ui/components/seal';
import { Spinner } from '@mitome/ui/components/spinner';
import { GUEST_STEPS, OnboardingShell, StepHeading, type OnboardingStepId } from '@/components/onboarding';
import { authClient } from '@/lib/auth-client';
import type { Me } from '@/lib/api';
import { meQuery, refreshMe } from '@/features/account/queries';
import { createKeys, createWorkspaceKey, saveKeys, type NewKeys } from '@/features/keys/setup';
import { setUnlockedKeys } from '@/features/keys/unlocked';
import { RecoveryKitCard, SavedCheckbox } from '@/features/keys/recovery-kit-card';
import { STARTER_TEMPLATES, TEMPLATES } from '@/features/templates/catalog';
import { TemplateGrid, useStartFromTemplate } from '@/features/templates/template-grid';

/** Where to continue after setting up keys (an invitation, say); local paths only. */
const localPath = (v: unknown) => (typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') ? v : undefined);

export const Route = createFileRoute('/setup')({
  validateSearch: (s: Record<string, unknown>): { redirect?: string } => ({ redirect: localPath(s['redirect']) }),
  beforeLoad: async ({ context, search }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (!me) throw redirect({ to: '/sign-up' });
    if (me.setup.vault) {
      const { unlockedKeys } = await import('@/features/keys/unlocked');
      throw redirect({ to: (await unlockedKeys(me.user.id)) ? (search.redirect ?? '/home') : '/unlock' });
    }
    return { me };
  },
  staticData: { title: 'Set up Mitome' },
  component: Setup,
});

/**
 * Steps 2–4 of setup. Answers to a form are sealed to its team's keys, made
 * here in the browser; Mitome only ever holds them encrypted with the recovery
 * key, so it can't read answers and can't reset that key. A guest ("Try it
 * now") skips straight to a first form: their keys are made the same way, and
 * the recovery kit comes when they save the workspace.
 */
function Setup() {
  const { me } = Route.useRouteContext();
  const { redirect: next } = Route.useSearch();
  const guest = me.user.isGuest;
  const [step, setStep] = useState<OnboardingStepId>(guest ? 'first-form' : 'workspace');
  const [keysReady, setKeysReady] = useState(false);
  const [keys, setKeys] = useState<NewKeys | null>(null);

  useEffect(() => {
    void createKeys(me.user.id).then(setKeys);
  }, [me.user.id]);

  return (
    <OnboardingShell current={step} steps={guest ? GUEST_STEPS : undefined}>
      {step === 'workspace' && <WorkspaceStep me={me} onDone={() => setStep('protect')} />}
      {step === 'protect' && <ProtectStep me={me} keys={keys} next={next} onDone={() => (setKeysReady(true), setStep('first-form'))} />}
      {step === 'first-form' && (guest && !keysReady ? <GuestKeys me={me} keys={keys} onReady={() => setKeysReady(true)} /> : <FirstFormStep guest={guest} />)}
    </OnboardingShell>
  );
}

function WorkspaceStep({ me, onDone }: { me: Me; onDone: () => void }) {
  const [name, setName] = useState(me.workspace?.name ?? '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const trimmed = name.trim();
    if (!me.workspace || !trimmed) return onDone();
    setBusy(true);
    if (trimmed !== me.workspace.name) {
      const { error } = await authClient.organization.update({ organizationId: me.workspace.id, data: { name: trimmed } });
      if (error) toast.error("Couldn't rename the workspace; you can do it later in Settings.");
    }
    setBusy(false);
    onDone();
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="max-w-md"
    >
      <StepHeading title="Name your workspace" description="Your forms live here, and teammates you invite later share it. People who answer see this name." />
      <Field>
        <FieldLabel htmlFor="workspace">Workspace name</FieldLabel>
        <Input id="workspace" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Northwind events" />
      </Field>
      <Button type="submit" size="lg" className="mt-8" disabled={busy || !name.trim()}>
        {busy && <Spinner />}
        Continue
        <ArrowRightIcon data-icon="inline-end" />
      </Button>
    </form>
  );
}

function ProtectStep({ me, keys, next, onDone }: { me: Me; keys: NewKeys | null; next?: string; onDone: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const finish = async () => {
    if (!keys) return;
    setBusy(true);
    try {
      await saveAndUnlock(me, keys);
      await refreshMe(queryClient);
      if (next) await navigate({ to: next });
      else onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Setting up your keys failed. Try again.');
      setBusy(false);
    }
  };

  return (
    <div className="max-w-xl">
      <StepHeading
        title="Protect your answers"
        description="Answers to your forms are locked so only your team can open them. Not even Mitome can. Your key stays in this browser; this recovery kit opens your answers on any other device."
      />
      <RecoveryKitCard recoveryKey={keys?.recoveryKey ?? null} account={me.user.email} onSaved={() => setSaved(true)} />
      <div className="mt-6">
        <SavedCheckbox checked={saved} onChange={setSaved} />
      </div>
      <Button size="lg" className="mt-8" disabled={!keys || !saved || busy} onClick={() => void finish()}>
        {busy && <Spinner />}
        Continue
        <ArrowRightIcon data-icon="inline-end" />
      </Button>
    </div>
  );
}

/** Stores the sealed vault, keeps the keys on this device, and makes the workspace's owner key if it has none. */
async function saveAndUnlock(me: Me, keys: NewKeys) {
  await saveKeys(me.user.id, keys);
  setUnlockedKeys(me.user.id, keys.contents);
  const workspace = me.workspace;
  if (workspace && !me.setup.workspaceKey && ['owner', 'admin'].some((r) => workspace.role.includes(r))) {
    await createWorkspaceKey(workspace.id, me.user.id, keys.contents);
  }
}

/** A guest's keys, made and stored without showing a recovery key (they get one when they save the workspace). */
function GuestKeys({ me, keys, onReady }: { me: Me; keys: NewKeys | null; onReady: () => void }) {
  const queryClient = useQueryClient();
  const started = useRef(false);
  useEffect(() => {
    if (!keys || started.current) return;
    started.current = true;
    void saveAndUnlock(me, keys)
      .then(() => refreshMe(queryClient))
      .then(onReady)
      .catch((err: unknown) => toast.error(err instanceof Error ? err.message : 'Setting up failed. Reload to try again.'));
  }, [keys, me, onReady, queryClient]);
  return (
    <div className="flex min-h-64 flex-col items-center justify-center gap-4 text-center">
      <Seal className="size-14 animate-pulse" />
      <p className="text-lg font-title tracking-tight">Making your guest workspace…</p>
      <p className="max-w-sm text-sm text-muted-foreground">Your keys are being made in this browser. Answers to your forms will be sealed to them.</p>
    </div>
  );
}

function FirstFormStep({ guest }: { guest: boolean }) {
  const { start, startingId } = useStartFromTemplate(true);
  const blank = TEMPLATES.find((t) => t.id === 'blank')!;
  return (
    <div>
      <StepHeading
        title={guest ? 'Your workspace is ready' : 'Make your first form'}
        description="Pick a form that hands out something limited. Every entry is one real person, and the spots go first come or by a draw nobody can rig. You can change everything."
      />
      <TemplateGrid templates={[...STARTER_TEMPLATES.slice(0, 5), blank]} start={start} startingId={startingId} columns={2} />
      <Link to="/home" className="mt-6 inline-block text-sm text-muted-foreground hover:text-foreground">
        Skip for now
      </Link>
    </div>
  );
}
